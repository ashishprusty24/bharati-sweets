const EventOrder = require("../models/EventOrder");
const Expense = require("../models/Expense");
const HomeExpense = require("../models/HomeExpense");
const DailyLedger = require("../models/DailyLedger");
const Inventory = require("../models/Inventory");
const Reminder = require("../models/Reminder");
const CreditCard = require("../models/CreditCard");
const CCLoan = require("../models/CCLoan");
const RegularOrder = require("../models/RegularOrder");
const HomeIntakeSetting = require("../models/HomeIntakeSetting");
const SipSplit = require("../models/SipSplit");
const dayjs = require("dayjs");

const calculateLedgerSales = (ledger) => {
  const ledgerObj = ledger.toObject ? ledger.toObject() : { ...ledger };
  const items = ledgerObj.items || [];
  const cashExpenseTotal = items
    .filter((i) => (i.type === "expense" || i.type === "investment") && i.paymentMode !== "bank")
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const bankExpenseTotal = items
    .filter((i) => (i.type === "expense" || i.type === "investment") && i.paymentMode === "bank")
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const cashIncomeTotal = items
    .filter((i) => i.type === "income" && i.paymentMode !== "bank")
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const bankIncomeTotal = items
    .filter((i) => i.type === "income" && i.paymentMode === "bank")
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);

  const derivedCash =
    Number(ledgerObj.closingBalance || 0) +
      cashExpenseTotal +
      Number(ledgerObj.cashToHome || 0) -
      Number(ledgerObj.openingBalance || 0) -
      Number(ledgerObj.otherIncome || 0) -
      cashIncomeTotal;

  const derivedDigital =
    Number(ledgerObj.closingBankBalance || 0) +
      bankExpenseTotal +
      Number(ledgerObj.digitalToHome || 0) -
      Number(ledgerObj.openingBankBalance || 0) -
      bankIncomeTotal;

  const cashSales = ledgerObj.cashSales || derivedCash;
  const digitalSales = ledgerObj.digitalSales || derivedDigital;

  return cashSales + digitalSales;
};

const getDateRange = async (period = "from_corrected", customStartDate, customEndDate) => {
  const now = new Date();
  let startDate;
  let endDate = customEndDate ? new Date(customEndDate) : new Date();

  if (customStartDate) {
    startDate = new Date(customStartDate);
  } else {
    startDate = new Date();
    if (period === "today") {
      startDate.setHours(0, 0, 0, 0);
    } else if (period === "from_corrected" || period === "corrected") {
      let setting = null;
      try {
        setting = await HomeIntakeSetting.findOne();
      } catch (sErr) {
        console.error("Error loading setting in getDateRange:", sErr);
      }
      const cutoff = setting?.effectiveDate
        ? dayjs(setting.effectiveDate).startOf("day")
        : dayjs("2026-10-01").startOf("day");
      startDate = cutoff.toDate();
    } else if (period === "6m") {
      startDate.setMonth(now.getMonth() - 6);
      startDate.setHours(0, 0, 0, 0);
    } else if (period === "1y") {
      startDate.setFullYear(now.getFullYear() - 1);
      startDate.setHours(0, 0, 0, 0);
    } else if (period === "2y") {
      startDate.setFullYear(now.getFullYear() - 2);
      startDate.setHours(0, 0, 0, 0);
    } else if (period === "all") {
      startDate = new Date(0);
    } else {
      startDate.setDate(now.getDate() - 30);
      startDate.setHours(0, 0, 0, 0);
    }
  }

  return { startDate, endDate };
};

const getSummaryData = async (period = "from_corrected", customStartDate, customEndDate) => {
  try {
    const { startDate, endDate } = await getDateRange(period, customStartDate, customEndDate);

    // Event sales (exclude cancelled orders)
    const [eventSalesData] = await EventOrder.aggregate([
      { $match: { orderStatus: { $ne: "cancelled" }, deliveryDate: { $gte: startDate, $lte: endDate } } },
      { $group: { _id: null, total: { $sum: "$totalAmount" }, paid: { $sum: "$paidAmount" } } }
    ]);

    // Daily Ledger sales
    const ledgers = await DailyLedger.find({ date: { $gte: startDate, $lte: endDate } });
    const ledgerSalesTotal = ledgers.reduce((sum, l) => sum + calculateLedgerSales(l), 0);

    const counterSalesTotal = ledgerSalesTotal;
    const eventSalesTotal = eventSalesData?.total || 0;
    const totalSales = eventSalesTotal + counterSalesTotal;

    // Shop Expenses — from DailyLedger items (and legacy Expense model if any)
    const isCCItem = (i) =>
      /cc loan|cc_loan|credit_card/i.test(i.category || "") ||
      /cc loan:/i.test(i.description || "");

    const ledgerExpensesTotal = ledgers.reduce((sum, l) => {
      const expItems = (l.items || []).filter((i) => i.type === "expense" && !isCCItem(i));
      return sum + expItems.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    }, 0);

    const [expenseData] = await Expense.aggregate([
      { $match: { date: { $gte: startDate, $lte: endDate } } },
      { $group: { _id: null, total: { $sum: "$amount" } } }
    ]);
    const shopExpenses = ledgerExpensesTotal + (expenseData?.total || 0);

    // Home Expenses — EXCLUDE non-expense categories & CC/loan borrowings:
    // - home_intake: money transfers from shop to home (not an expense)
    // - cc_loan: CC Loan withdrawals (funded by loan, not shop profit)
    // - credit_card_bill: CC bill payments (funded by credit card)
    // - Any expense where paymentSource is cc_loan or credit_card
    // NOTE: cc_loan_repayment IS included when paidFrom home_cash/bank_account
    //       because real money leaves the shop — affects net profit!
    // Also exclude daily_ledger auto-synced duplicates and ledgerItemId-linked records
    const EXCLUDED_CATEGORIES = ["home_intake", "cc_loan"];
    const [homeExpenseData] = await HomeExpense.aggregate([
      {
        $match: {
          date: { $gte: startDate, $lte: endDate },
          category: { $nin: EXCLUDED_CATEGORIES },
          paymentSource: { $nin: ["cc_loan", "credit_card"] },
          sourceTag: { $ne: "daily_ledger" },
          $or: [
            { ledgerItemId: null },
            { ledgerItemId: { $exists: false } },
            { ledgerItemId: "" }
          ]
        }
      },
      { $group: { _id: null, total: { $sum: "$amount" } } }
    ]);
    const totalHomeExpenses = homeExpenseData?.total || 0;

    const totalExpenses = shopExpenses + totalHomeExpenses;
    const netProfit = totalSales - totalExpenses;

    // Active Shop Cash & Bank Balance
    const latestLedger = await DailyLedger.findOne().sort({ date: -1 });
    let shopCash = 0;
    let shopBank = 0;

    if (latestLedger) {
      if (Number(latestLedger.closingBalance) > 0) {
        shopCash = Number(latestLedger.closingBalance);
      } else {
        const items = (latestLedger.items || []).filter(
          (i) => !/cc loan|cc_loan|credit_card/i.test(i.category || "") && !/cc loan:/i.test(i.description || "")
        );
        const cashExpenses = items
          .filter((i) => i.type === "expense" && i.paymentMode !== "bank")
          .reduce((s, i) => s + (Number(i.amount) || 0), 0);
        const cashIncome = items
          .filter((i) => i.type === "income" && i.paymentMode !== "bank")
          .reduce((s, i) => s + (Number(i.amount) || 0), 0);
        const cashSales = Number(latestLedger.cashSales || 0);
        const runningCash =
          Number(latestLedger.openingBalance || 0) +
          cashSales +
          cashIncome -
          cashExpenses -
          Number(latestLedger.cashToHome || 0);

        if (runningCash > 0) {
          shopCash = runningCash;
        } else if (Number(latestLedger.openingBalance) > 0) {
          shopCash = Number(latestLedger.openingBalance);
        } else {
          const prev = await DailyLedger.findOne({ closingBalance: { $gt: 0 } }).sort({ date: -1 });
          shopCash = prev ? Number(prev.closingBalance) : 0;
        }
      }

      if (Number(latestLedger.closingBankBalance) > 0) {
        shopBank = Number(latestLedger.closingBankBalance);
      } else {
        const items = (latestLedger.items || []).filter(
          (i) => !/cc loan|cc_loan|credit_card/i.test(i.category || "") && !/cc loan:/i.test(i.description || "")
        );
        const bankExpenses = items
          .filter((i) => i.type === "expense" && i.paymentMode === "bank")
          .reduce((s, i) => s + (Number(i.amount) || 0), 0);
        const bankIncome = items
          .filter((i) => i.type === "income" && i.paymentMode === "bank")
          .reduce((s, i) => s + (Number(i.amount) || 0), 0);
        const digitalSales = Number(latestLedger.digitalSales || 0);
        const runningBank =
          Number(latestLedger.openingBankBalance || 0) +
          digitalSales +
          bankIncome -
          bankExpenses -
          Number(latestLedger.digitalToHome || 0);

        if (runningBank > 0) {
          shopBank = runningBank;
        } else if (Number(latestLedger.openingBankBalance) > 0) {
          shopBank = Number(latestLedger.openingBankBalance);
        } else {
          const prev = await DailyLedger.findOne({ closingBankBalance: { $gt: 0 } }).sort({ date: -1 });
          shopBank = prev ? Number(prev.closingBankBalance) : 0;
        }
      }
    }

    // Home Intake Cash & Bank Balance
    let setting = null;
    try {
      setting = await HomeIntakeSetting.findOne();
    } catch (sErr) {
      console.error("Error loading HomeIntakeSetting in dashboard:", sErr);
    }

    const effectiveCutoff = setting?.effectiveDate
      ? dayjs(setting.effectiveDate).startOf("day")
      : dayjs("2026-10-01").startOf("day");

    const isIntakeCat = (cat = "") => {
      const norm = String(cat).toLowerCase().trim();
      return norm === "home_intake" || norm === "home intake" || norm === "intake";
    };

    // If period is "all" (raw all-time), fetch all history; otherwise filter from effectiveCutoff
    const homeExpenseDateQuery = period === "all"
      ? {}
      : { date: { $gte: effectiveCutoff.toDate() } };

    const allHomeExpenses = await HomeExpense.find({
      ...homeExpenseDateQuery,
      sourceTag: { $ne: "daily_ledger" },
      $or: [{ ledgerItemId: null }, { ledgerItemId: { $exists: false } }, { ledgerItemId: "" }],
    });

    const homeIntake = allHomeExpenses.filter((e) => isIntakeCat(e.category));
    const homeReceivedCash = homeIntake
      .filter((e) => e.paymentSource === "home_cash" || !e.paymentSource)
      .reduce((s, e) => s + (e.amount || 0), 0);
    const homeReceivedBank = homeIntake
      .filter((e) => e.paymentSource === "bank_account")
      .reduce((s, e) => s + (e.amount || 0), 0);

    const homeSpent = allHomeExpenses.filter((e) => !isIntakeCat(e.category));
    const homeSpentCash = homeSpent
      .filter((e) => e.paymentSource === "home_cash" || !e.paymentSource)
      .reduce((s, e) => s + (e.amount || 0), 0);
    const homeSpentBank = homeSpent
      .filter((e) => e.paymentSource === "bank_account")
      .reduce((s, e) => s + (e.amount || 0), 0);

    const cashOpening = period === "all" ? 0 : Number(setting?.cashOpeningBalance || 0);
    const bankOpening = period === "all" ? 0 : Number(setting?.bankOpeningBalance || 0);

    const homeRemainingCash = cashOpening + homeReceivedCash - homeSpentCash;
    const homeRemainingBank = bankOpening + homeReceivedBank - homeSpentBank;

    // Combined Cash In Hand & Bank Balance (Home + Shop)
    const cashInHand = shopCash + homeRemainingCash;
    const bankBalance = shopBank + homeRemainingBank;

    // Credit Card & CC Loan payables — use correct virtual field names
    const creditCards = await CreditCard.find();
    const cardPayables = creditCards.reduce((s, c) => s + Number(c.currentOutstanding || 0), 0);

    const ccLoans = await CCLoan.find();
    const loanPayables = ccLoans.reduce((s, l) => s + Number(l.currentUtilized || 0), 0);

    const totalPayables = cardPayables + loanPayables;

    // Active event orders pending delivery & balance due
    const activeEventOrders = await EventOrder.find({ orderStatus: { $in: ["pending", "confirmed", "preparing"] } });
    const pendingOrdersCount = activeEventOrders.length;
    const totalBalanceDue = activeEventOrders.reduce((s, o) => s + Math.max(0, Number(o.totalAmount || 0) - Number(o.paidAmount || 0)), 0);

    // Low Stock Items (quantity <= minStock)
    const inventoryAll = await Inventory.find();
    const lowStockItemsCount = inventoryAll.filter(i => (i.quantity <= (i.minStock || 5)) || i.status === "low-stock" || i.status === "out-of-stock").length;

    return {
      totalSales,
      counterSales: counterSalesTotal,
      eventSales: eventSalesTotal,
      totalExpenses,
      netProfit,
      cashInHand,
      bankBalance,
      totalPayables,
      pendingOrders: pendingOrdersCount,
      totalBalanceDue,
      lowStockItems: lowStockItemsCount,
    };
  } catch (err) {
    throw { status: 500, message: err.message };
  }
};

const aggregateSalesBuckets = async (startDate, endDate, isMonthly) => {
  const groupFormat = isMonthly ? "%Y-%m" : "%Y-%m-%d";

  const eventSales = await EventOrder.aggregate([
    { $match: { orderStatus: { $ne: "cancelled" }, deliveryDate: { $gte: startDate, $lte: endDate } } },
    {
      $group: {
        _id: { $dateToString: { format: groupFormat, date: "$deliveryDate" } },
        amount: { $sum: "$totalAmount" },
      },
    },
  ]);

  const ledgers = await DailyLedger.find({ date: { $gte: startDate, $lte: endDate } });
  const ledgerSales = ledgers.map((l) => {
    const dateStr = l.date.toISOString().split("T")[0];
    return {
      _id: isMonthly ? dateStr.slice(0, 7) : dateStr,
      amount: calculateLedgerSales(l),
    };
  });

  const salesMap = {};
  const counterMap = {};
  const eventMap = {};
  eventSales.forEach((sale) => {
    eventMap[sale._id] = (eventMap[sale._id] || 0) + sale.amount;
    salesMap[sale._id] = (salesMap[sale._id] || 0) + sale.amount;
  });
  ledgerSales.forEach((sale) => {
    counterMap[sale._id] = (counterMap[sale._id] || 0) + sale.amount;
    salesMap[sale._id] = (salesMap[sale._id] || 0) + sale.amount;
  });

  const keys = [];
  if (isMonthly) {
    const curr = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
    const limit = new Date(endDate.getFullYear(), endDate.getMonth() + 1, 1);
    while (curr < limit) {
      keys.push(curr.toISOString().split("-").slice(0, 2).join("-"));
      curr.setMonth(curr.getMonth() + 1);
    }
  } else {
    const curr = new Date(startDate);
    curr.setHours(0, 0, 0, 0);
    const limit = new Date(endDate);
    limit.setHours(23, 59, 59, 999);
    while (curr <= limit) {
      keys.push(curr.toISOString().split("T")[0]);
      curr.setDate(curr.getDate() + 1);
    }
  }

  return { keys, salesMap, counterMap, eventMap };
};

const getSalesData = async (period = "from_corrected", customStartDate, customEndDate, compMode = "prev_period") => {
  try {
    const { startDate, endDate } = await getDateRange(period, customStartDate, customEndDate);
    const now = new Date();
    const effectiveEnd = endDate > now ? now : endDate;
    const diffDays = Math.ceil((effectiveEnd - startDate) / (1000 * 60 * 60 * 24));
    const isMonthly = diffDays > 60 || ["2y", "1y", "all"].includes(period);

    const currentBuckets = await aggregateSalesBuckets(startDate, effectiveEnd, isMonthly);

    let prevKeys = [];
    let prevSalesMap = {};
    if (compMode && compMode !== "none") {
      let prevStart;
      let prevEnd;
      if (compMode === "prev_year") {
        prevStart = dayjs(startDate).subtract(1, "year").toDate();
        prevEnd = dayjs(effectiveEnd).subtract(1, "year").toDate();
      } else {
        const spanMs = Math.max(24 * 60 * 60 * 1000, effectiveEnd.getTime() - startDate.getTime());
        prevEnd = new Date(startDate.getTime() - 1);
        prevStart = new Date(prevEnd.getTime() - spanMs);
      }
      const prevBuckets = await aggregateSalesBuckets(prevStart, prevEnd, isMonthly);
      prevKeys = prevBuckets.keys;
      prevSalesMap = prevBuckets.salesMap;
    }

    const salesData = currentBuckets.keys.map((key, idx) => {
      const prevKey = prevKeys[idx];
      return {
        date: key,
        amount: currentBuckets.salesMap[key] || 0,
        counterSales: currentBuckets.counterMap[key] || 0,
        eventSales: currentBuckets.eventMap[key] || 0,
        prevAmount: compMode !== "none" ? (prevKey ? (prevSalesMap[prevKey] || 0) : 0) : null,
      };
    });

    return salesData.sort((a, b) => new Date(a.date) - new Date(b.date));
  } catch (err) {
    throw { status: 500, message: err.message };
  }
};

const classifyExpenseCategory = (item) => {
  const cat = String(item.category || "").toLowerCase().trim();
  return cat || "other";
};

const getExpensesData = async (period = "from_corrected", customStartDate, customEndDate) => {
  try {
    const { startDate, endDate } = await getDateRange(period, customStartDate, customEndDate);

    const isCCItem = (i) =>
      /cc loan|cc_loan|credit_card/i.test(i.category || "") ||
      /cc loan:/i.test(i.description || "");

    const catMap = {};

    // 1. DailyLedger expenses
    const ledgers = await DailyLedger.find({ date: { $gte: startDate, $lte: endDate } });
    ledgers.forEach(l => {
      (l.items || []).forEach(i => {
        if (i.type === "expense" && !isCCItem(i)) {
          const cat = classifyExpenseCategory(i);
          catMap[cat] = (catMap[cat] || 0) + (Number(i.amount) || 0);
        }
      });
    });

    // 2. Legacy Expense model (if any)
    const shopExpenses = await Expense.aggregate([
      { $match: { date: { $gte: startDate, $lte: endDate } } },
      { $group: { _id: "$category", amount: { $sum: "$amount" } } },
      { $project: { category: "$_id", amount: 1, _id: 0 } }
    ]);
    shopExpenses.forEach(item => {
      if (!item.category) return;
      const catKey = item.category.toLowerCase().replace(/\s+/g, "_");
      catMap[catKey] = (catMap[catKey] || 0) + item.amount;
    });

    // 3. HomeExpense (excluding non-operating CC borrowings and intake)
    const EXCLUDED_CATEGORIES = ["home_intake", "cc_loan"];
    const homeExpenses = await HomeExpense.aggregate([
      {
        $match: {
          date: { $gte: startDate, $lte: endDate },
          category: { $nin: EXCLUDED_CATEGORIES },
          paymentSource: { $nin: ["cc_loan", "credit_card"] },
          sourceTag: { $ne: "daily_ledger" },
          $or: [
            { ledgerItemId: null },
            { ledgerItemId: { $exists: false } },
            { ledgerItemId: "" }
          ]
        }
      },
      { $group: { _id: "$category", amount: { $sum: "$amount" } } },
      { $project: { category: "$_id", amount: 1, _id: 0 } }
    ]);

    homeExpenses.forEach(item => {
      if (!item.category) return;
      const catKey = item.category.toLowerCase().replace(/\s+/g, "_");
      catMap[catKey] = (catMap[catKey] || 0) + item.amount;
    });

    const categories = Object.keys(catMap).map(key => ({
      category: key,
      amount: catMap[key]
    })).sort((a, b) => b.amount - a.amount);

    return categories;
  } catch (err) {
    throw { status: 500, message: err.message };
  }
};

const getPopularProducts = async () => {
  try {
    const eventProducts = await EventOrder.aggregate([
      { $unwind: "$items" },
      {
        $group: {
          _id: "$items.itemId",
          name: { $first: "$items.name" },
          quantitySold: { $sum: "$items.quantity" },
          revenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
        },
      },
    ]);

    const regularProducts = await RegularOrder.aggregate([
      { $unwind: "$items" },
      {
        $group: {
          _id: "$items.itemId",
          name: { $first: "$items.name" },
          quantitySold: { $sum: "$items.quantity" },
          revenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
        },
      },
    ]);

    const productMap = new Map();
    [...eventProducts, ...regularProducts].forEach((product) => {
      if (!product._id) return;
      const id = product._id.toString();
      if (productMap.has(id)) {
        const existing = productMap.get(id);
        existing.quantitySold += product.quantitySold;
        existing.revenue += product.revenue;
      } else {
        productMap.set(id, { ...product, _id: id });
      }
    });

    const products = Array.from(productMap.values())
      .sort((a, b) => b.quantitySold - a.quantitySold)
      .slice(0, 5);

    const inventoryIds = products.map((p) => p._id).filter(id => id);
    const inventoryItems = await Inventory.find({
      _id: { $in: inventoryIds },
    });

    const productsWithCategory = products.map((product) => {
      const item = inventoryItems.find((i) => i._id.toString() === product._id);
      return {
        ...product,
        category: item?.category || "Sweets",
        kitchenSection: item?.kitchenSection || "Sweets",
        unit: item?.unit || "kg",
      };
    });

    return productsWithCategory;
  } catch (err) {
    throw { status: 500, message: err.message };
  }
};

const getPendingOrders = async () => {
  try {
    const orders = await EventOrder.find({ orderStatus: { $in: ["pending", "confirmed", "preparing"] } })
      .sort({ deliveryDate: 1 })
      .limit(6);
    return orders;
  } catch (err) {
    throw { status: 500, message: err.message };
  }
};

const getUpcomingReminders = async () => {
  try {
    const today = new Date();
    const nextMonth = new Date();
    nextMonth.setDate(today.getDate() + 30);
    const upcoming = [];
    
    const reminders = await Reminder.find();
    reminders.forEach(reminder => {
      const anniv = new Date(reminder.eventDate);
      const thisYearAnniv = new Date(today.getFullYear(), anniv.getMonth(), anniv.getDate());
      
      if (thisYearAnniv < new Date(today.getFullYear(), today.getMonth(), today.getDate())) {
        thisYearAnniv.setFullYear(today.getFullYear() + 1);
      }

      if (thisYearAnniv >= today && thisYearAnniv <= nextMonth) {
        upcoming.push({
          id: reminder._id,
          customerName: reminder.customerName,
          spouseName: reminder.secondaryName,
          phone: reminder.phone,
          date: thisYearAnniv,
          originalDate: reminder.eventDate,
          eventType: reminder.eventType || "Event"
        });
      }
    });

    upcoming.sort((a, b) => a.date - b.date);
    return upcoming.slice(0, 10);
  } catch (err) {
    throw { status: 500, message: err.message };
  }
};

const extractInvestmentsFromLedgers = (ledgerList = []) => {
  const list = [];
  for (const l of ledgerList) {
    const dateStr = l.date ? dayjs(l.date).format("YYYY-MM-DD") : "";
    const seenInLedger = new Set();

    // 1. From ledger items (type === "investment")
    (l.items || []).forEach((item) => {
      if (item.type === "investment" && Number(item.amount) > 0) {
        const desc = item.description ? item.description.trim() : "Investment";
        let invType = "Other";
        if (/fd|fixed deposit/i.test(desc)) invType = "FD";
        else if (/mutual fund|mf/i.test(desc)) invType = "Mutual Fund";
        else if (/sip/i.test(desc)) invType = "SIP";
        else if (/gold/i.test(desc)) invType = "Gold";
        else if (/ppf|lic/i.test(desc)) invType = "PPF / LIC";

        const key = `${desc.toLowerCase()}_${Number(item.amount)}`;
        seenInLedger.add(key);

        list.push({
          id: item._id ? item._id.toString() : `${dateStr}_${Math.random()}`,
          date: dateStr,
          name: desc,
          amount: Number(item.amount),
          type: invType,
          paymentMode: item.paymentMode || "cash",
          notes: `Daily Ledger entry (${item.paymentMode || "cash"})`,
        });
      }
    });

    // 2. Also check l.investments for any entries not captured in items
    (l.investments || []).forEach((inv) => {
      if (Number(inv.amount) > 0 && inv.name) {
        const key = `${inv.name.trim().toLowerCase()}_${Number(inv.amount)}`;
        if (!seenInLedger.has(key)) {
          seenInLedger.add(key);
          list.push({
            id: inv._id ? inv._id.toString() : `${dateStr}_${Math.random()}`,
            date: dateStr,
            name: inv.name.trim(),
            amount: Number(inv.amount),
            type: inv.type || "SIP",
            paymentMode: "bank",
            notes: inv.notes || "Recorded in Daily Ledger",
          });
        }
      }
    });
  }
  return list;
};

const getInvestmentsData = async (period = "from_corrected", customStartDate, customEndDate) => {
  try {
    const { startDate, endDate } = await getDateRange(period, customStartDate, customEndDate);

    // 1. Fetch ledgers for the requested period
    const ledgers = await DailyLedger.find({ date: { $gte: startDate, $lte: endDate } }).sort({ date: -1 });

    // 2. Fetch all ledgers for lifetime/all-time stats
    const allLedgers = await DailyLedger.find().sort({ date: -1 });

    const periodInvestments = extractInvestmentsFromLedgers(ledgers);
    const allInvestments = extractInvestmentsFromLedgers(allLedgers);

    const periodTotal = periodInvestments.reduce((s, i) => s + i.amount, 0);
    const allTimeTotal = allInvestments.reduce((s, i) => s + i.amount, 0);

    const activeList = periodInvestments.length > 0 ? periodInvestments : allInvestments;
    const typeMap = {};
    const modeMap = { cash: 0, bank: 0 };

    activeList.forEach((i) => {
      typeMap[i.type] = (typeMap[i.type] || 0) + i.amount;
      const mode = (i.paymentMode || "cash").toLowerCase();
      modeMap[mode] = (modeMap[mode] || 0) + i.amount;
    });

    const breakdownByType = Object.keys(typeMap)
      .map((k) => ({
        type: k,
        amount: typeMap[k],
        percent: (periodInvestments.length > 0 ? periodTotal : allTimeTotal) > 0
          ? Math.round((typeMap[k] / (periodInvestments.length > 0 ? periodTotal : allTimeTotal)) * 100)
          : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const recentInvestments = [...(periodInvestments.length > 0 ? periodInvestments : allInvestments)]
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 10);

    // Build month-end SIP pool & split summary across all months with SIPs or saved splits
    const sipByMonth = {};
    allInvestments
      .filter((i) => i.type === "SIP")
      .forEach((i) => {
        const monthKey = i.date ? i.date.slice(0, 7) : "";
        if (monthKey) {
          sipByMonth[monthKey] = (sipByMonth[monthKey] || 0) + (Number(i.amount) || 0);
        }
      });

    const savedSplits = await SipSplit.find().sort({ month: -1 });
    const splitByMonth = {};
    savedSplits.forEach((s) => {
      splitByMonth[s.month] = s;
    });

    const allMonths = Array.from(
      new Set([...Object.keys(sipByMonth), ...Object.keys(splitByMonth), dayjs().format("YYYY-MM")])
    ).sort((a, b) => (a < b ? 1 : -1));

    const sipMonthlySummary = allMonths.map((month) => {
      const poolTotal = sipByMonth[month] || 0;
      const doc = splitByMonth[month];
      const allocations = doc?.allocations || [];
      const allocatedTotal = allocations.reduce((s, a) => s + (Number(a.amount) || 0), 0);
      return {
        month,
        poolTotal,
        allocatedTotal,
        remainingTotal: poolTotal - allocatedTotal,
        allocations,
        notes: doc?.notes || "",
      };
    });

    return {
      periodTotal,
      allTimeTotal,
      count: periodInvestments.length,
      allTimeCount: allInvestments.length,
      breakdownByType,
      breakdownByMode: modeMap,
      recentInvestments,
      sipMonthlySummary,
    };
  } catch (err) {
    throw { status: 500, message: err.message };
  }
};

const getSipSplits = async (month) => {
  try {
    const allLedgers = await DailyLedger.find().sort({ date: -1 });
    const allInvestments = extractInvestmentsFromLedgers(allLedgers);
    const sipByMonth = {};
    allInvestments
      .filter((i) => i.type === "SIP")
      .forEach((i) => {
        const monthKey = i.date ? i.date.slice(0, 7) : "";
        if (monthKey) {
          sipByMonth[monthKey] = (sipByMonth[monthKey] || 0) + (Number(i.amount) || 0);
        }
      });

    if (month) {
      const doc = await SipSplit.findOne({ month });
      const poolTotal = sipByMonth[month] || 0;
      const allocations = doc?.allocations || [];
      const allocatedTotal = allocations.reduce((s, a) => s + (Number(a.amount) || 0), 0);
      return {
        month,
        poolTotal,
        allocatedTotal,
        remainingTotal: poolTotal - allocatedTotal,
        allocations,
        notes: doc?.notes || "",
      };
    }

    const docs = await SipSplit.find().sort({ month: -1 });
    return docs;
  } catch (err) {
    throw { status: 500, message: err.message };
  }
};

const saveSipSplit = async (payload = {}) => {
  try {
    const month = String(payload.month || "").trim();
    if (!/^\d{4}-\d{2}$/.test(month)) {
      throw { status: 400, message: "Valid month (YYYY-MM) is required" };
    }
    const allocations = (payload.allocations || [])
      .filter((a) => a && a.name && String(a.name).trim() && Number(a.amount) > 0)
      .map((a) => ({
        name: String(a.name).trim(),
        amount: Number(a.amount),
        category: a.category || "SIP",
        notes: a.notes ? String(a.notes).trim() : "",
      }));

    const doc = await SipSplit.findOneAndUpdate(
      { month },
      { month, allocations, notes: payload.notes || "" },
      { upsert: true, new: true, runValidators: true }
    );
    return doc;
  } catch (err) {
    throw { status: err.status || 400, message: err.message };
  }
};

const deleteSipSplit = async (month) => {
  try {
    const cleanMonth = String(month || "").trim();
    if (!/^\d{4}-\d{2}$/.test(cleanMonth)) {
      throw { status: 400, message: "Valid month (YYYY-MM) is required" };
    }
    await SipSplit.findOneAndDelete({ month: cleanMonth });
    return { success: true, month: cleanMonth };
  } catch (err) {
    throw { status: err.status || 400, message: err.message };
  }
};

const getFinancialHealthData = async () => {
  try {
    const creditCards = await CreditCard.find();
    const ccLoans = await CCLoan.find();
    return { creditCards, ccLoans };
  } catch (err) {
    throw { status: 500, message: err.message };
  }
};

module.exports = {
  getSummaryData,
  getSalesData,
  getExpensesData,
  getPopularProducts,
  getPendingOrders,
  getUpcomingReminders,
  getFinancialHealthData,
  getInvestmentsData,
  getSipSplits,
  saveSipSplit,
  deleteSipSplit,
};
