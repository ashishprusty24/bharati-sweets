const HomeExpense = require("../models/HomeExpense");
const HomeIntakeSetting = require("../models/HomeIntakeSetting");
const Vendor = require("../models/Vendor");
const Staff = require("../models/Staff");
const CreditCard = require("../models/CreditCard");
const CCLoan = require("../models/CCLoan");
const DailyLedger = require("../models/DailyLedger");
const {
  settleCardTransactionsWithPayment,
  revertCardSettlementOnDelete,
} = require("./creditCardController");
const dayjs = require("dayjs");

const escapeRegex = (str = "") => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const recomputeLedgerTotals = (ledger) => {
  const items = ledger.items || [];
  const cashExpenseTotal = items
    .filter((i) => (i.type === "expense" || i.type === "investment") && i.paymentMode !== "bank")
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);
  const bankExpenseTotal = items
    .filter((i) => (i.type === "expense" || i.type === "investment") && i.paymentMode === "bank")
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);

  ledger.totalExpenses = items
    .filter((i) => i.type === "expense")
    .reduce((s, i) => s + (Number(i.amount) || 0), 0);

  ledger.cashSales = Math.max(
    0,
    Number(ledger.closingBalance || 0) +
      cashExpenseTotal +
      Number(ledger.cashToHome || 0) -
      Number(ledger.openingBalance || 0) -
      Number(ledger.otherIncome || 0)
  );

  ledger.digitalSales = Math.max(
    0,
    Number(ledger.closingBankBalance || 0) +
      bankExpenseTotal +
      Number(ledger.digitalToHome || 0) -
      Number(ledger.openingBankBalance || 0)
  );
};

// Two-way sync: recalculate DailyLedger cashToHome & digitalToHome from HomeExpense entries on that date
const syncHomeIntakeToLedger = async (dateVal) => {
  if (!dateVal) return;
  try {
    const dateStr = dayjs(dateVal).format("YYYY-MM-DD");
    const targetDate = new Date(`${dateStr}T00:00:00.000Z`);
    const endOfDay = new Date(`${dateStr}T23:59:59.999Z`);

    const ledger = await DailyLedger.findOne({ date: targetDate });
    if (!ledger) return;

    const intakeEntries = await HomeExpense.find({
      date: { $gte: targetDate, $lte: endOfDay },
      category: { $regex: /^(home_intake|home intake|intake)$/i },
    });

    const cashToHome = intakeEntries
      .filter((e) => e.paymentSource === "home_cash" || !e.paymentSource)
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const digitalToHome = intakeEntries
      .filter((e) => e.paymentSource === "bank_account")
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);

    ledger.cashToHome = cashToHome;
    ledger.digitalToHome = digitalToHome;
    recomputeLedgerTotals(ledger);
    await ledger.save();
  } catch (err) {
    console.error("Two-way sync HomeIntake -> DailyLedger error:", err);
  }
};

// Two-way sync: update or remove a DailyLedger item when its synced HomeExpense (staff_salary) is edited/deleted
const syncLedgerStaffItemChange = async (exp, action = "update") => {
  if (!exp?.ledgerItemId) return;
  try {
    const ledger = await DailyLedger.findOne({ "items._id": exp.ledgerItemId });
    if (!ledger) return;

    const idx = (ledger.items || []).findIndex((i) => String(i._id) === String(exp.ledgerItemId));
    if (idx === -1) return;

    if (action === "delete") {
      ledger.items.splice(idx, 1);
    } else {
      ledger.items[idx].description = (exp.description || "").trim() || ledger.items[idx].description;
      ledger.items[idx].amount = Number(exp.amount) || 0;
      ledger.items[idx].paymentMode = exp.paymentSource === "bank_account" ? "bank" : "cash";
    }

    recomputeLedgerTotals(ledger);
    await ledger.save();
  } catch (err) {
    console.error("Two-way sync StaffSalary -> DailyLedger error:", err);
  }
};

const getHomeExpenses = (query = {}) => {
  return new Promise(async (resolve, reject) => {
    try {
      const filter = {
        // Exclude general auto-synced daily ledger shop expenses, but include staff_salary synced from Daily Ledger
        $or: [
          {
            sourceTag: { $ne: "daily_ledger" },
            $or: [{ ledgerItemId: null }, { ledgerItemId: { $exists: false } }, { ledgerItemId: "" }],
          },
          {
            sourceTag: "daily_ledger",
            category: "staff_salary",
          },
        ],
      };

      if (query.startDate || query.endDate) {
        filter.date = {};
        if (query.startDate) filter.date.$gte = dayjs(query.startDate).startOf("day").toDate();
        if (query.endDate) filter.date.$lte = dayjs(query.endDate).endOf("day").toDate();
      }

      if (query.category) {
        filter.category = query.category;
      }

      const expenses = await HomeExpense.find(filter)
        .populate("staffId", "name")
        .populate("vendorId", "name")
        .populate("creditCardId", "cardName last4Digits")
        .populate("ccLoanId", "accountName bankName accountNumber")
        .sort({ date: -1 });

      resolve(expenses);
    } catch (err) {
      reject({ status: 500, message: err.message });
    }
  });
};

const isIntakeCategory = (cat = "") => {
  const norm = String(cat).toLowerCase().trim();
  return (
    norm === "home_intake" ||
    norm === "home intake" ||
    norm === "intake"
  );
};

const NON_VENDOR_CATEGORIES = new Set([
  "personal",
  "staff_salary",
  "credit_card_bill",
  "cc_loan",
  "cc_loan_repayment",
  "credit_card",
]);

const createHomeExpense = (data) => {
  return new Promise(async (resolve, reject) => {
    try {
      // Auto-vendor creation and transaction logging for supplier/named expense items
      if (data.description && !isIntakeCategory(data.category) && !NON_VENDOR_CATEGORIES.has(data.category)) {
        try {
          const vendorName = data.description.trim();
          let vendor = null;
          if (data.vendorId) {
            vendor = await Vendor.findById(data.vendorId);
          } else {
            vendor = await Vendor.findOne({ name: new RegExp("^" + escapeRegex(vendorName) + "$", "i") });
          }

          if (!vendor) {
            vendor = new Vendor({
              name: vendorName,
              type: data.category === "supplier_payment" ? "flour" : "other",
              contact: "Auto-created from Expense",
              address: "N/A",
              rate: 0,
            });
            await vendor.save();
          }

          if (vendor) {
            data.vendorId = vendor._id;
            const txDate = data.date ? new Date(data.date) : new Date();
            vendor.transactions.push({
              date: txDate,
              quantity: 1,
              amount: Number(data.amount) || 0,
              paymentMethod: data.paymentSource === "bank_account" ? "bank" : "cash",
            });
            vendor.lastPaymentDate = txDate;
            await vendor.save();
          }
        } catch (vErr) {
          console.error("Auto-vendor creation error in homeExpense:", vErr);
        }
      }

      // Auto assign default ccLoanId if paymentSource is cc_loan or category is cc_loan/cc_loan_repayment
      if ((data.paymentSource === "cc_loan" || data.category === "cc_loan" || data.category === "cc_loan_repayment") && !data.ccLoanId) {
        try {
          const defaultLoan = await CCLoan.findOne();
          if (defaultLoan) data.ccLoanId = defaultLoan._id;
        } catch (e) {
          console.error("Error finding default CCLoan:", e);
        }
      }

      // Auto assign default creditCardId if paymentSource is credit_card or category is credit_card_bill
      if ((data.paymentSource === "credit_card" || data.category === "credit_card_bill") && !data.creditCardId) {
        try {
          const defaultCard = await CreditCard.findOne();
          if (defaultCard) data.creditCardId = defaultCard._id;
        } catch (e) {
          console.error("Error finding default CreditCard:", e);
        }
      }

      const expense = new HomeExpense(data);
      const saved = await expense.save();

      // --- AUTO SYNC TO CREDIT CARD TRANSACTIONS / BILL PAYMENTS ---
      if (data.paymentSource === "credit_card" || data.category === "credit_card_bill") {
        try {
          const cardId = data.creditCardId?._id || data.creditCardId;
          const card = cardId ? await CreditCard.findById(cardId) : await CreditCard.findOne();
          if (card) {
            if (data.category === "credit_card_bill") {
              const billAmount = Number(data.amount) || 0;
              const billPaidFrom =
                data.paymentSource === "bank_account"
                  ? "bank_account"
                  : data.paymentSource === "cc_loan"
                  ? "cc_loan"
                  : "home_cash";
              card.billPayments.push({
                date: data.date ? new Date(data.date) : new Date(),
                amount: billAmount,
                paidFrom: billPaidFrom,
                ccLoanId: data.ccLoanId || null,
                expenseId: saved._id,
                notes: data.notes || data.description || "Bill payment from Home Expense",
              });
              settleCardTransactionsWithPayment(card, billAmount);
            } else {
              const expDesc = (data.description || "").trim() || (data.notes || "").trim() || "Card Expense";
              const expNotes = data.notes && data.notes.trim() !== expDesc ? data.notes.trim() : (data.notes || "");
              const expCat = data.category || "other";
              card.transactions.push({
                date: data.date ? new Date(data.date) : new Date(),
                description: expDesc,
                notes: expNotes,
                amount: Number(data.amount) || 0,
                category: expCat,
                expenseId: saved._id,
                isSettled: false,
              });
            }
            await card.save();
          }
        } catch (ccErr) {
          console.error("Credit card transaction sync error in homeExpense:", ccErr);
        }
      }

      // --- AUTO SYNC TO CC LOAN WITHDRAWALS / REPAYMENTS ---
      if (data.paymentSource === "cc_loan" || data.category === "cc_loan" || data.category === "cc_loan_repayment") {
        try {
          const loanId = data.ccLoanId?._id || data.ccLoanId;
          const ccAccount = loanId ? await CCLoan.findById(loanId) : await CCLoan.findOne();
          if (ccAccount) {
            if (data.category === "cc_loan_repayment") {
              ccAccount.repayments.push({
                date: data.date ? new Date(data.date) : new Date(),
                amount: Number(data.amount) || 0,
                paidFrom: data.paymentSource === "bank_account" ? "bank_account" : "home_cash",
                notes: data.notes || data.description || "Repayment via Home Expense",
              });
            } else {
              const expDesc = (data.description || "").trim() || (data.notes || "").trim() || "Loan Withdrawal";
              const expNotes = data.notes && data.notes.trim() !== expDesc ? data.notes.trim() : (data.notes || "");
              const expCat = data.category || "other";
              ccAccount.withdrawals.push({
                date: data.date ? new Date(data.date) : new Date(),
                description: expDesc,
                category: expCat,
                notes: expNotes,
                expenseId: saved._id,
                amount: Number(data.amount) || 0,
                isRepaid: false,
              });
            }
            await ccAccount.save();
          }
        } catch (ccErr) {
          console.error("CC Loan withdrawal sync error in homeExpense:", ccErr);
        }
      }

      // Two-way sync: if Home Intake was created from Expenses, update DailyLedger cashToHome/digitalToHome
      if (isIntakeCategory(saved.category)) {
        await syncHomeIntakeToLedger(saved.date);
      }

      const populated = await HomeExpense.findById(saved._id)
        .populate("staffId", "name")
        .populate("vendorId", "name")
        .populate("creditCardId", "cardName last4Digits")
        .populate("ccLoanId", "accountName bankName accountNumber");
      resolve(populated);
    } catch (err) {
      reject({ status: 400, message: err.message });
    }
  });
};

const updateHomeExpense = (id, data) => {
  return new Promise(async (resolve, reject) => {
    try {
      const oldExp = await HomeExpense.findById(id);
      if (!oldExp) return reject({ status: 404, message: "Home expense not found" });

      // Clean IDs if passed as objects
      if (data.ccLoanId && typeof data.ccLoanId === "object") {
        data.ccLoanId = data.ccLoanId._id || data.ccLoanId.id;
      }
      if (data.creditCardId && typeof data.creditCardId === "object") {
        data.creditCardId = data.creditCardId._id || data.creditCardId.id;
      }

      // If updating to CC Loan and no ccLoanId is passed, find default CCLoan account
      if ((data.paymentSource === "cc_loan" || data.category === "cc_loan" || data.category === "cc_loan_repayment") && !data.ccLoanId) {
        try {
          const defaultLoan = await CCLoan.findOne();
          if (defaultLoan) data.ccLoanId = defaultLoan._id;
        } catch (e) {
          console.error("Error finding default CCLoan in update:", e);
        }
      }

      // If updating to Credit Card and no creditCardId is passed, find default CreditCard
      if ((data.paymentSource === "credit_card" || data.category === "credit_card_bill") && !data.creditCardId) {
        try {
          const defaultCard = await CreditCard.findOne();
          if (defaultCard) data.creditCardId = defaultCard._id;
        } catch (e) {
          console.error("Error finding default CreditCard in update:", e);
        }
      }

      // If updating vendor info
      const effectiveCat = data.category || oldExp.category;
      if (data.description && !isIntakeCategory(effectiveCat) && !NON_VENDOR_CATEGORIES.has(effectiveCat)) {
        try {
          const vendorName = data.description.trim();
          let vendor = null;
          if (data.vendorId) {
            vendor = await Vendor.findById(data.vendorId);
          } else {
            vendor = await Vendor.findOne({ name: new RegExp("^" + escapeRegex(vendorName) + "$", "i") });
          }
          if (vendor) {
            data.vendorId = vendor._id;
          }
        } catch (vErr) {
          console.error("Auto-vendor update error:", vErr);
        }
      }

      // Determine previous state
      const oldIsLoan = oldExp.paymentSource === "cc_loan" || oldExp.category === "cc_loan" || oldExp.category === "cc_loan_repayment";
      const oldLoanId = (oldExp.ccLoanId?._id || oldExp.ccLoanId)?.toString();

      // Determine new state
      const newPaymentSource = data.paymentSource !== undefined ? data.paymentSource : oldExp.paymentSource;
      const newCategory = data.category !== undefined ? data.category : oldExp.category;
      const newIsLoan = newPaymentSource === "cc_loan" || newCategory === "cc_loan" || newCategory === "cc_loan_repayment";
      let newLoanId = (data.ccLoanId?._id || data.ccLoanId || (newIsLoan ? oldLoanId : null))?.toString();
      if (newIsLoan && !newLoanId) {
        const defaultLoan = await CCLoan.findOne();
        if (defaultLoan) {
          newLoanId = defaultLoan._id.toString();
          data.ccLoanId = defaultLoan._id;
        }
      }

      // Perform update on HomeExpense
      const updated = await HomeExpense.findByIdAndUpdate(id, data, {
        new: true,
        runValidators: true,
      })
        .populate("staffId", "name")
        .populate("vendorId", "name")
        .populate("creditCardId", "cardName last4Digits")
        .populate("ccLoanId", "accountName bankName accountNumber");

      // ─── SYNC CC LOAN CHANGES ───
      try {
        if (oldIsLoan && !newIsLoan) {
          // REMOVED from CC Loan: Remove withdrawal / repayment from CCLoan account
          let oldAccount = oldLoanId ? await CCLoan.findById(oldLoanId) : null;
          if (!oldAccount) {
            oldAccount = await CCLoan.findOne({
              $or: [
                { "withdrawals.expenseId": oldExp._id },
                { "withdrawals.amount": Number(oldExp.amount) },
                { "repayments.amount": Number(oldExp.amount) }
              ]
            });
          }
          if (oldAccount) {
            if (oldExp.category === "cc_loan_repayment") {
              const rpIdx = oldAccount.repayments.findIndex(
                (r) => Number(r.amount) === Number(oldExp.amount)
              );
              if (rpIdx > -1) {
                oldAccount.repayments.splice(rpIdx, 1);
                await oldAccount.save();
              }
            } else {
              const wdIdx = oldAccount.withdrawals.findIndex(
                (w) =>
                  (w.expenseId && String(w.expenseId) === String(oldExp._id)) ||
                  (Number(w.amount) === Number(oldExp.amount) &&
                    (w.description === oldExp.description ||
                      w.description === "Withdrawal via Home Expense" ||
                      dayjs(w.date).isSame(dayjs(oldExp.date), "day")))
              );
              const finalIdx = wdIdx > -1 ? wdIdx : oldAccount.withdrawals.findIndex((w) => Number(w.amount) === Number(oldExp.amount));
              if (finalIdx > -1) {
                oldAccount.withdrawals.splice(finalIdx, 1);
                await oldAccount.save();
              }
            }
          }
        } else if (!oldIsLoan && newIsLoan) {
          // ADDED to CC Loan: Add withdrawal / repayment to CCLoan account
          let newAccount = newLoanId ? await CCLoan.findById(newLoanId) : await CCLoan.findOne();
          if (newAccount) {
            if (newCategory === "cc_loan_repayment") {
              newAccount.repayments.push({
                date: updated.date ? new Date(updated.date) : new Date(),
                amount: Number(updated.amount) || 0,
                paidFrom: updated.paymentSource === "bank_account" ? "bank_account" : "home_cash",
                notes: updated.notes || updated.description || "Repayment via Home Expense",
              });
            } else {
              const expDesc = (updated.description || "").trim() || (updated.notes || "").trim() || "Loan Withdrawal";
              const expNotes = updated.notes && updated.notes.trim() !== expDesc ? updated.notes.trim() : (updated.notes || "");
              const expCat = updated.category || "other";
              newAccount.withdrawals.push({
                date: updated.date ? new Date(updated.date) : new Date(),
                description: expDesc,
                category: expCat,
                notes: expNotes,
                expenseId: updated._id,
                amount: Number(updated.amount) || 0,
                isRepaid: false,
              });
            }
            await newAccount.save();
          }
        } else if (oldIsLoan && newIsLoan) {
          // REMAINED on CC Loan: Update or move withdrawal / repayment
          const sameAccount = oldLoanId && newLoanId && oldLoanId === newLoanId;
          let oldAccount = oldLoanId ? await CCLoan.findById(oldLoanId) : await CCLoan.findOne({
            $or: [
              { "withdrawals.expenseId": oldExp._id },
              { "withdrawals.amount": Number(oldExp.amount) }
            ]
          });

          const expDesc = (updated.description || "").trim() || (updated.notes || "").trim() || "Loan Withdrawal";
          const expNotes = updated.notes && updated.notes.trim() !== expDesc ? updated.notes.trim() : (updated.notes || "");
          const expCat = updated.category || "other";

          if (!sameAccount && oldLoanId && newLoanId) {
            // Account changed
            if (oldAccount) {
              const wdIdx = oldAccount.withdrawals.findIndex((w) =>
                (w.expenseId && String(w.expenseId) === String(oldExp._id)) ||
                Number(w.amount) === Number(oldExp.amount)
              );
              if (wdIdx > -1) {
                oldAccount.withdrawals.splice(wdIdx, 1);
                await oldAccount.save();
              }
            }
            const destAccount = await CCLoan.findById(newLoanId);
            if (destAccount) {
              destAccount.withdrawals.push({
                date: updated.date ? new Date(updated.date) : new Date(),
                description: expDesc,
                category: expCat,
                notes: expNotes,
                expenseId: updated._id,
                amount: Number(updated.amount) || 0,
                isRepaid: false,
              });
              await destAccount.save();
            }
          } else {
            // Same account: update existing entry
            let account = oldAccount || (newLoanId ? await CCLoan.findById(newLoanId) : await CCLoan.findOne());
            if (account) {
              const wd = account.withdrawals.find(
                (w) =>
                  (w.expenseId && String(w.expenseId) === String(updated._id)) ||
                  (Number(w.amount) === Number(oldExp.amount) &&
                    (w.description === oldExp.description ||
                      w.description === "Withdrawal via Home Expense" ||
                      dayjs(w.date).isSame(dayjs(oldExp.date), "day")))
              ) || account.withdrawals.find((w) => Number(w.amount) === Number(oldExp.amount));

              if (wd) {
                wd.amount = Number(updated.amount) || 0;
                wd.description = expDesc;
                wd.notes = expNotes;
                wd.category = expCat;
                wd.expenseId = updated._id;
                wd.date = updated.date ? new Date(updated.date) : wd.date;
                await account.save();
              } else {
                // If not found, create new withdrawal
                account.withdrawals.push({
                  date: updated.date ? new Date(updated.date) : new Date(),
                  description: expDesc,
                  category: expCat,
                  notes: expNotes,
                  expenseId: updated._id,
                  amount: Number(updated.amount) || 0,
                  isRepaid: false,
                });
                await account.save();
              }
            }
          }
        }
      } catch (ccErr) {
        console.error("Error syncing CCLoan on expense update:", ccErr);
      }

      // ─── SYNC CREDIT CARD CHANGES ───
      const oldIsCC = oldExp.paymentSource === "credit_card" || oldExp.category === "credit_card_bill";
      const oldCardId = (oldExp.creditCardId?._id || oldExp.creditCardId)?.toString();
      const newIsCC = newPaymentSource === "credit_card" || newCategory === "credit_card_bill";
      let newCardId = (data.creditCardId?._id || data.creditCardId || (newIsCC ? oldCardId : null))?.toString();
      if (newIsCC && !newCardId) {
        const defaultCard = await CreditCard.findOne();
        if (defaultCard) {
          newCardId = defaultCard._id.toString();
          data.creditCardId = defaultCard._id;
        }
      }

      try {
        const expDesc = (updated.description || "").trim() || (updated.notes || "").trim() || "Card Expense";
        const expNotes = updated.notes && updated.notes.trim() !== expDesc ? updated.notes.trim() : (updated.notes || "");
        const expCat = updated.category || "other";

        if (oldIsCC && !newIsCC) {
          let oldCard = oldCardId ? await CreditCard.findById(oldCardId) : await CreditCard.findOne({
            $or: [
              { "transactions.expenseId": oldExp._id },
              { "transactions.amount": Number(oldExp.amount) }
            ]
          });
          if (oldCard) {
            if (oldExp.category === "credit_card_bill") {
              const bpIdx = oldCard.billPayments.findIndex((b) => Number(b.amount) === Number(oldExp.amount));
              if (bpIdx > -1) {
                oldCard.billPayments.splice(bpIdx, 1);
                await oldCard.save();
              }
            } else {
              const idx = oldCard.transactions.findIndex((t) =>
                (t.expenseId && String(t.expenseId) === String(oldExp._id)) ||
                Number(t.amount) === Number(oldExp.amount)
              );
              if (idx > -1) {
                oldCard.transactions.splice(idx, 1);
                await oldCard.save();
              }
            }
          }
        } else if (!oldIsCC && newIsCC) {
          let newCard = newCardId ? await CreditCard.findById(newCardId) : await CreditCard.findOne();
          if (newCard) {
            if (newCategory === "credit_card_bill") {
              const billAmount = Number(updated.amount) || 0;
              const billPaidFrom =
                updated.paymentSource === "bank_account"
                  ? "bank_account"
                  : updated.paymentSource === "cc_loan"
                  ? "cc_loan"
                  : "home_cash";
              newCard.billPayments.push({
                date: updated.date ? new Date(updated.date) : new Date(),
                amount: billAmount,
                paidFrom: billPaidFrom,
                ccLoanId: updated.ccLoanId || null,
                expenseId: updated._id,
                notes: updated.notes || updated.description || "Bill payment from Home Expense",
              });
              settleCardTransactionsWithPayment(newCard, billAmount);
            } else {
              newCard.transactions.push({
                date: updated.date ? new Date(updated.date) : new Date(),
                description: expDesc,
                notes: expNotes,
                amount: Number(updated.amount) || 0,
                category: expCat,
                expenseId: updated._id,
                isSettled: false,
              });
            }
            await newCard.save();
          }
        } else if (oldIsCC && newIsCC) {
          const sameCard = oldCardId && newCardId && oldCardId === newCardId;
          let oldCard = oldCardId ? await CreditCard.findById(oldCardId) : await CreditCard.findOne({
            $or: [
              { "transactions.expenseId": oldExp._id },
              { "transactions.amount": Number(oldExp.amount) }
            ]
          });
          if (!sameCard && oldCardId && newCardId) {
            if (oldCard) {
              const idx = oldCard.transactions.findIndex((t) =>
                (t.expenseId && String(t.expenseId) === String(oldExp._id)) ||
                Number(t.amount) === Number(oldExp.amount)
              );
              if (idx > -1) {
                oldCard.transactions.splice(idx, 1);
                await oldCard.save();
              }
            }
            const destCard = await CreditCard.findById(newCardId);
            if (destCard) {
              destCard.transactions.push({
                date: updated.date ? new Date(updated.date) : new Date(),
                description: expDesc,
                notes: expNotes,
                amount: Number(updated.amount) || 0,
                category: expCat,
                expenseId: updated._id,
                isSettled: false,
              });
              await destCard.save();
            }
          } else {
            let card = oldCard || (newCardId ? await CreditCard.findById(newCardId) : await CreditCard.findOne());
            if (card) {
              if (newCategory === "credit_card_bill") {
                const bp = card.billPayments.find(
                  (b) => (b.expenseId && String(b.expenseId) === String(updated._id)) ||
                    (Number(b.amount) === Number(oldExp.amount) && dayjs(b.date).isSame(dayjs(oldExp.date), "day"))
                ) || card.billPayments.find((b) => Number(b.amount) === Number(oldExp.amount));
                const billPaidFrom =
                  updated.paymentSource === "bank_account"
                    ? "bank_account"
                    : updated.paymentSource === "cc_loan"
                    ? "cc_loan"
                    : "home_cash";
                if (bp) {
                  bp.amount = Number(updated.amount) || 0;
                  bp.paidFrom = billPaidFrom;
                  bp.ccLoanId = updated.ccLoanId || bp.ccLoanId;
                  bp.expenseId = updated._id;
                  bp.notes = updated.notes || updated.description || bp.notes;
                  bp.date = updated.date ? new Date(updated.date) : bp.date;
                } else {
                  const billAmount = Number(updated.amount) || 0;
                  card.billPayments.push({
                    date: updated.date ? new Date(updated.date) : new Date(),
                    amount: billAmount,
                    paidFrom: billPaidFrom,
                    ccLoanId: updated.ccLoanId || null,
                    expenseId: updated._id,
                    notes: updated.notes || updated.description || "Bill payment from Home Expense",
                  });
                  settleCardTransactionsWithPayment(card, billAmount);
                }
                await card.save();
              } else {
                const txn = card.transactions.find((t) =>
                  (t.expenseId && String(t.expenseId) === String(updated._id)) ||
                  (Number(t.amount) === Number(oldExp.amount) &&
                    (t.description === oldExp.description || dayjs(t.date).isSame(dayjs(oldExp.date), "day")))
                ) || card.transactions.find((t) => Number(t.amount) === Number(oldExp.amount));

                if (txn) {
                  txn.amount = Number(updated.amount) || 0;
                  txn.description = expDesc;
                  txn.notes = expNotes;
                  txn.category = expCat;
                  txn.expenseId = updated._id;
                  txn.date = updated.date ? new Date(updated.date) : txn.date;
                  await card.save();
                } else {
                  card.transactions.push({
                    date: updated.date ? new Date(updated.date) : new Date(),
                    description: expDesc,
                    notes: expNotes,
                    amount: Number(updated.amount) || 0,
                    category: expCat,
                    expenseId: updated._id,
                    isSettled: false,
                  });
                  await card.save();
                }
              }
            }
          }
        }
      } catch (ccErr) {
        console.error("Error syncing CreditCard on expense update:", ccErr);
      }

      // Two-way sync back to DailyLedger for Home Intake & synced Staff Salary entries
      if (isIntakeCategory(oldExp.category) || isIntakeCategory(updated.category)) {
        await syncHomeIntakeToLedger(oldExp.date);
        if (!dayjs(oldExp.date).isSame(dayjs(updated.date), "day")) {
          await syncHomeIntakeToLedger(updated.date);
        }
      }
      if (updated.ledgerItemId) {
        await syncLedgerStaffItemChange(updated, "update");
      }

      resolve(updated);
    } catch (err) {
      reject({ status: 400, message: err.message });
    }
  });
};

const deleteHomeExpense = (id) => {
  return new Promise(async (resolve, reject) => {
    try {
      const exp = await HomeExpense.findById(id);
      if (!exp) return reject({ status: 404, message: "Home expense not found" });

      // Cascade delete: Remove matching transaction or billPayment from CreditCard
      if (exp.creditCardId || exp.paymentSource === "credit_card" || exp.category === "credit_card_bill") {
        try {
          const cardId = exp.creditCardId?._id || exp.creditCardId;
          const card = cardId ? await CreditCard.findById(cardId) : await CreditCard.findOne({
            $or: [
              { "transactions.expenseId": exp._id },
              { "transactions.amount": Number(exp.amount) },
              { "billPayments.amount": Number(exp.amount) }
            ]
          });
          if (card) {
            if (exp.category === "credit_card_bill") {
              const bpIndex = card.billPayments.findIndex(
                (b) =>
                  (b.expenseId && String(b.expenseId) === String(exp._id)) ||
                  Number(b.amount) === Number(exp.amount)
              );
              if (bpIndex > -1) {
                revertCardSettlementOnDelete(card, card.billPayments[bpIndex].amount);
                card.billPayments.splice(bpIndex, 1);
                await card.save();
              }
            } else {
              const txnIndex = card.transactions.findIndex(
                (t) =>
                  (t.expenseId && String(t.expenseId) === String(exp._id)) ||
                  (Number(t.amount) === Number(exp.amount) &&
                    (t.description === exp.description ||
                      t.description === `Expense via Credit Card` ||
                      exp.description?.includes(t.description) ||
                      t.description?.includes(exp.description?.replace(/^CC:\s*/i, "")) ||
                      dayjs(t.date).isSame(dayjs(exp.date), "day")))
              );
              const finalIdx = txnIndex > -1 ? txnIndex : card.transactions.findIndex((t) => Number(t.amount) === Number(exp.amount));
              if (finalIdx > -1) {
                card.transactions.splice(finalIdx, 1);
                await card.save();
              }
            }
          }
        } catch (ccErr) {
          console.error("Error cascade-deleting CreditCard transaction on expense delete:", ccErr);
        }
      }

      // Cascade delete: Remove matching withdrawal or repayment from CCLoan
      if (exp.ccLoanId || exp.paymentSource === "cc_loan" || exp.category === "cc_loan" || exp.category === "cc_loan_repayment") {
        try {
          const accountId = exp.ccLoanId?._id || exp.ccLoanId;
          const ccAccount = accountId ? await CCLoan.findById(accountId) : await CCLoan.findOne({
            $or: [
              { "withdrawals.expenseId": exp._id },
              { "withdrawals.amount": Number(exp.amount) },
              { "repayments.amount": Number(exp.amount) }
            ]
          });
          if (ccAccount) {
            if (exp.category === "cc_loan_repayment") {
              const rpIndex = ccAccount.repayments.findIndex(
                (r) => Number(r.amount) === Number(exp.amount)
              );
              if (rpIndex > -1) {
                ccAccount.repayments.splice(rpIndex, 1);
                await ccAccount.save();
              }
            } else {
              const wdIndex = ccAccount.withdrawals.findIndex(
                (w) =>
                  (w.expenseId && String(w.expenseId) === String(exp._id)) ||
                  (Number(w.amount) === Number(exp.amount) &&
                    (w.description === exp.description ||
                      w.description === `Withdrawal via Home Expense` ||
                      exp.description?.includes(w.description) ||
                      w.description?.includes(exp.description?.replace(/^CC Loan:\s*/i, "")) ||
                      dayjs(w.date).isSame(dayjs(exp.date), "day")))
              );
              const finalIdx = wdIndex > -1 ? wdIndex : ccAccount.withdrawals.findIndex((w) => Number(w.amount) === Number(exp.amount));
              if (finalIdx > -1) {
                ccAccount.withdrawals.splice(finalIdx, 1);
                await ccAccount.save();
              }
            }
          }
        } catch (ccErr) {
          console.error("Error cascade-deleting CCLoan withdrawal on expense delete:", ccErr);
        }
      }

      const result = await HomeExpense.findByIdAndDelete(id);

      // Two-way sync back to DailyLedger on delete
      if (isIntakeCategory(exp.category)) {
        await syncHomeIntakeToLedger(exp.date);
      }
      if (exp.ledgerItemId) {
        await syncLedgerStaffItemChange(exp, "delete");
      }

      resolve(result);
    } catch (err) {
      reject({ status: 500, message: err.message });
    }
  });
};

const getHomeExpenseSummary = (query = {}) => {
  return new Promise(async (resolve, reject) => {
    try {
      let setting = null;
      try {
        setting = await HomeIntakeSetting.findOne();
      } catch (sErr) {
        console.error("Error loading HomeIntakeSetting:", sErr);
      }

      const effectiveCutoff = setting?.effectiveDate
        ? dayjs(setting.effectiveDate).startOf("day")
        : dayjs("2026-10-01").startOf("day");

      const isAllTime = query.allTime === "true" || query.allTime === true;
      const isRaw = query.raw === "true" || query.raw === true;

      let dateFilter = {};
      let isApplied = true;
      let startPeriod = null;
      let endPeriod = null;

      if (query.startDate || query.endDate) {
        dateFilter.date = {};
        if (query.startDate) {
          startPeriod = dayjs(query.startDate).startOf("day").toDate();
          dateFilter.date.$gte = startPeriod;
        }
        if (query.endDate) {
          endPeriod = dayjs(query.endDate).endOf("day").toDate();
          dateFilter.date.$lte = endPeriod;
        }
        // Opening balance applies if startDate is on/after cutoff date OR in cutoff month
        const startDay = query.startDate ? dayjs(query.startDate) : null;
        if (startDay && startDay.isBefore(effectiveCutoff, "day") && !startDay.isSame(effectiveCutoff, "month")) {
          isApplied = false;
        }
      } else if (isRaw) {
        // True raw historical data (unadjusted)
        dateFilter = {};
        isApplied = false;
      } else if (isAllTime) {
        // All-Time Corrected (from effective cutoff date)
        startPeriod = effectiveCutoff.toDate();
        dateFilter.date = { $gte: startPeriod };
        isApplied = true;
      } else {
        // Default current month
        startPeriod = dayjs().startOf("month").toDate();
        endPeriod = dayjs().endOf("month").toDate();
        dateFilter.date = { $gte: startPeriod, $lte: endPeriod };
        isApplied = dayjs().isSame(effectiveCutoff, "month") || dayjs().isAfter(effectiveCutoff);
      }

      // Include normal expenses + synced staff salary from Daily Ledger
      const expenses = await HomeExpense.find({
        ...dateFilter,
        $or: [
          {
            sourceTag: { $ne: "daily_ledger" },
            $or: [{ ledgerItemId: null }, { ledgerItemId: { $exists: false } }, { ledgerItemId: "" }],
          },
          {
            sourceTag: "daily_ledger",
            category: "staff_salary",
          },
        ],
      });

      const isExcludedFromNetExpenses = (e) =>
        isIntakeCategory(e.category) ||
        e.category === "staff_salary" ||
        e.category === "cc_loan" ||
        e.paymentSource === "credit_card" ||
        e.paymentSource === "cc_loan";

      const total = expenses
        .filter((e) => !isExcludedFromNetExpenses(e))
        .reduce((s, e) => s + (e.amount || 0), 0);

      const byCategory = expenses.reduce((acc, e) => {
        acc[e.category] = (acc[e.category] || 0) + (e.amount || 0);
        return acc;
      }, {});

      const bySource = expenses.reduce((acc, e) => {
        acc[e.paymentSource] = (acc[e.paymentSource] || 0) + (e.amount || 0);
        return acc;
      }, {});

      const bySourceTag = expenses.reduce((acc, e) => {
        const tag = e.sourceTag || "direct";
        acc[tag] = (acc[tag] || 0) + (e.amount || 0);
        return acc;
      }, {});

      // ── HOME INTAKE BALANCE CALCULATION (WITH OPENING BALANCE RECONCILIATION) ──
      // (isIntakeCategory is defined at top-level)

      // Money RECEIVED into home (intake entries)
      const intakeEntries = expenses.filter((e) => isIntakeCategory(e.category));
      const receivedCash = intakeEntries
        .filter((e) => e.paymentSource === "home_cash" || !e.paymentSource)
        .reduce((s, e) => s + (e.amount || 0), 0);
      const receivedBank = intakeEntries
        .filter((e) => e.paymentSource === "bank_account")
        .reduce((s, e) => s + (e.amount || 0), 0);

      // Money SPENT from home funds (non-intake entries)
      // NOTE: Exclude daily_ledger staff salaries from spentCash/spentBank because shop counter cash already paid it!
      const spentEntries = expenses.filter(
        (e) => !isIntakeCategory(e.category) && e.sourceTag !== "daily_ledger"
      );
      const spentCash = spentEntries
        .filter((e) => e.paymentSource === "home_cash" || !e.paymentSource)
        .reduce((s, e) => s + (e.amount || 0), 0);
      const spentBank = spentEntries
        .filter((e) => e.paymentSource === "bank_account")
        .reduce((s, e) => s + (e.amount || 0), 0);
      const spentCreditCard = spentEntries
        .filter((e) => e.paymentSource === "credit_card")
        .reduce((s, e) => s + (e.amount || 0), 0);
      const spentCCLoan = spentEntries
        .filter((e) => e.paymentSource === "cc_loan")
        .reduce((s, e) => s + (e.amount || 0), 0);

      const cashOpening = isApplied ? Number(setting?.cashOpeningBalance || 0) : 0;
      const bankOpening = isApplied ? Number(setting?.bankOpeningBalance || 0) : 0;

      const remainingCash = cashOpening + receivedCash - spentCash;
      const remainingBank = bankOpening + receivedBank - spentBank;

      resolve({
        total,
        count: expenses.length,
        byCategory,
        bySource,
        bySourceTag,
        homeIntakeSummary: {
          totalReceived: receivedCash + receivedBank,
          totalSpent: spentCash + spentBank,
          openingBalance: {
            cash: Number(setting?.cashOpeningBalance || 0),
            bank: Number(setting?.bankOpeningBalance || 0),
            total: Number(setting?.cashOpeningBalance || 0) + Number(setting?.bankOpeningBalance || 0),
            effectiveDate: effectiveCutoff.format("YYYY-MM-DD"),
            notes: setting?.notes || "",
            isApplied,
          },
          received: { cash: receivedCash, bank: receivedBank },
          spent: { cash: spentCash, bank: spentBank, creditCard: spentCreditCard, ccLoan: spentCCLoan },
          remaining: {
            cash: remainingCash,
            bank: remainingBank,
            total: remainingCash + remainingBank,
          },
          // Legacy fields for backward compatibility
          total: receivedCash + receivedBank,
          cash: receivedCash,
          bank: receivedBank,
        },
        period: { startDate: startPeriod, endDate: endPeriod },
      });
    } catch (err) {
      reject({ status: 500, message: err.message });
    }
  });
};

const getHomeIntakeSetting = () => {
  return new Promise(async (resolve, reject) => {
    try {
      let setting = await HomeIntakeSetting.findOne();
      if (!setting) {
        setting = await HomeIntakeSetting.create({
          cashOpeningBalance: 0,
          bankOpeningBalance: 0,
          effectiveDate: new Date("2026-10-01T00:00:00.000Z"),
          notes: "",
        });
      }
      resolve(setting);
    } catch (err) {
      reject({ status: 500, message: err.message });
    }
  });
};

const saveHomeIntakeSetting = (data) => {
  return new Promise(async (resolve, reject) => {
    try {
      const payload = {
        cashOpeningBalance: Number(data.cashOpeningBalance || 0),
        bankOpeningBalance: Number(data.bankOpeningBalance || 0),
        effectiveDate: data.effectiveDate ? new Date(data.effectiveDate) : new Date("2026-10-01T00:00:00.000Z"),
        notes: data.notes || "",
      };
      let setting = await HomeIntakeSetting.findOne();
      if (setting) {
        setting = await HomeIntakeSetting.findByIdAndUpdate(setting._id, payload, { new: true, upsert: true });
      } else {
        setting = await HomeIntakeSetting.create(payload);
      }
      resolve(setting);
    } catch (err) {
      reject({ status: 500, message: err.message });
    }
  });
};

module.exports = {
  getHomeExpenses,
  createHomeExpense,
  updateHomeExpense,
  deleteHomeExpense,
  getHomeExpenseSummary,
  getHomeIntakeSetting,
  saveHomeIntakeSetting,
};
