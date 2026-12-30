const CreditCard = require("../models/CreditCard");
const Vendor = require("../models/Vendor");
const CCLoan = require("../models/CCLoan");

const getAllCards = () => {
  return new Promise(async (resolve, reject) => {
    try {
      const cards = await CreditCard.find();
      resolve(cards);
    } catch (err) {
      reject({ status: 500, message: err.message });
    }
  });
};

const getCardById = (id) => {
  return new Promise(async (resolve, reject) => {
    try {
      const card = await CreditCard.findById(id);
      if (!card) return reject({ status: 404, message: "Card not found" });
      resolve(card);
    } catch (err) {
      reject({ status: 500, message: err.message });
    }
  });
};

const createCard = (data) => {
  return new Promise(async (resolve, reject) => {
    try {
      const card = new CreditCard(data);
      const newCard = await card.save();
      resolve(newCard);
    } catch (err) {
      reject({ status: 400, message: err.message });
    }
  });
};

const updateCard = (id, data) => {
  return new Promise(async (resolve, reject) => {
    try {
      const card = await CreditCard.findByIdAndUpdate(
        id,
        { cardName: data.cardName, last4Digits: data.last4Digits, cardType: data.cardType, creditLimit: data.creditLimit },
        { new: true, runValidators: true }
      );
      if (!card) return reject({ status: 404, message: "Card not found" });
      resolve(card);
    } catch (err) {
      reject({ status: 400, message: err.message });
    }
  });
};

const deleteCard = (id) => {
  return new Promise(async (resolve, reject) => {
    try {
      const result = await CreditCard.findByIdAndDelete(id);
      if (!result) return reject({ status: 404, message: "Card not found" });
      resolve(result);
    } catch (err) {
      reject({ status: 500, message: err.message });
    }
  });
};

// --- Transaction operations ---

const HomeExpense = require("../models/HomeExpense");

const escapeRegex = (str = "") => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const settleCardTransactionsWithPayment = (card, paymentAmount) => {
  const unappliedCashbacks = (card.cashbacks || []).filter((c) => !c.isApplied);
  const unappliedSum = unappliedCashbacks.reduce((s, c) => s + (Number(c.amount) || 0), 0);
  let remaining = Number(paymentAmount || 0) + unappliedSum;

  for (const txn of card.transactions || []) {
    if (!txn.isSettled && remaining > 0) {
      if (remaining >= txn.amount) {
        txn.isSettled = true;
        remaining -= txn.amount;
      } else {
        break; // Partial — don't mark as settled
      }
    }
  }

  const totalSettledAmount = Number(paymentAmount || 0) + unappliedSum - remaining;
  let cashbackConsumed = Math.max(0, totalSettledAmount - Number(paymentAmount || 0));
  for (const cb of unappliedCashbacks) {
    if (cashbackConsumed >= cb.amount && cb.amount > 0) {
      cb.isApplied = true;
      cashbackConsumed -= cb.amount;
    }
  }
};

const revertCardSettlementOnDelete = (card, deletedPaymentAmount) => {
  let toRevert = Number(deletedPaymentAmount) || 0;
  if (toRevert <= 0) return;

  // Un-settle transactions from newest to oldest up to the deleted payment amount
  const txns = card.transactions || [];
  for (let i = txns.length - 1; i >= 0 && toRevert > 0; i--) {
    if (txns[i].isSettled && txns[i].amount <= toRevert) {
      txns[i].isSettled = false;
      toRevert -= txns[i].amount;
    }
  }

  // Re-open any cashbacks that were only applied because of that bill settlement
  if (toRevert > 0) {
    const cbs = card.cashbacks || [];
    for (let i = cbs.length - 1; i >= 0 && toRevert > 0; i--) {
      if (cbs[i].isApplied) {
        cbs[i].isApplied = false;
        toRevert -= cbs[i].amount;
      }
    }
  }
};

const addTransaction = (cardId, txnData) => {
  return new Promise(async (resolve, reject) => {
    try {
      const card = await CreditCard.findById(cardId);
      if (!card) return reject({ status: 404, message: "Card not found" });

      const merchantName = (txnData.merchant || txnData.description || "").trim();
      const txDate = txnData.date ? new Date(txnData.date) : new Date();

      if (merchantName) {
        try {
          let vendor = await Vendor.findOne({ name: new RegExp("^" + escapeRegex(merchantName) + "$", "i") });
          if (!vendor) {
            vendor = new Vendor({
              name: merchantName,
              type: "other",
              contact: "Auto-created from Credit Card",
              address: "N/A",
              rate: 0,
            });
            await vendor.save();
          }

          if (vendor) {
            vendor.transactions.push({
              date: txDate,
              quantity: 1,
              amount: Number(txnData.amount) || 0,
              paymentMethod: "card",
              card: card._id,
            });
            vendor.lastPaymentDate = txDate;
            await vendor.save();
          }
        } catch (vErr) {
          console.error("Auto-vendor creation error in credit card transaction:", vErr);
        }
      }

      // Sync to HomeExpense with paymentSource = "credit_card"
      // Visible in expenses table, but excluded from net profit & daily ledger until bill is paid!
      let savedExpenseId = null;
      try {
        const desc = merchantName ? `CC: ${merchantName}` : (txnData.description || "Credit Card Transaction");
        const homeExp = new HomeExpense({
          date: txDate,
          description: desc,
          amount: Number(txnData.amount) || 0,
          category: txnData.category === "vendor_payment" ? "supplier_payment" : (txnData.category || "credit_card"),
          paymentSource: "credit_card",
          creditCardId: card._id,
          notes: txnData.notes || "",
        });
        const savedExp = await homeExp.save();
        savedExpenseId = savedExp._id;
      } catch (hErr) {
        console.error("CC txn home expense sync error:", hErr);
      }

      card.transactions.push({
        date: txDate,
        description: txnData.description || merchantName || "Credit Card Transaction",
        amount: Number(txnData.amount) || 0,
        category: txnData.category || "other",
        notes: txnData.notes || "",
        expenseId: savedExpenseId,
        isSettled: Boolean(txnData.isSettled),
      });
      await card.save();
      resolve(card);
    } catch (err) {
      reject({ status: 400, message: err.message });
    }
  });
};

const dayjs = require("dayjs");

const deleteTransaction = (cardId, txnId) => {
  return new Promise(async (resolve, reject) => {
    try {
      const card = await CreditCard.findById(cardId);
      if (!card) return reject({ status: 404, message: "Card not found" });

      const txn = card.transactions.id(txnId);
      if (txn) {
        // Cascade delete corresponding HomeExpense (prefer exact expenseId match)
        try {
          const HomeExpense = require("../models/HomeExpense");
          let deleted = null;
          if (txn.expenseId) {
            deleted = await HomeExpense.findByIdAndDelete(txn.expenseId);
          }
          if (!deleted) {
            const targetDate = dayjs(txn.date).startOf("day").toDate();
            const nextDay = dayjs(txn.date).endOf("day").toDate();
            await HomeExpense.findOneAndDelete({
              creditCardId: card._id,
              amount: txn.amount,
              date: { $gte: targetDate, $lte: nextDay },
            });
          }
        } catch (hErr) {
          console.error("Failed to delete matching HomeExpense on CC transaction delete:", hErr);
        }
        card.transactions.pull(txnId);
      }

      await card.save();
      resolve(card);
    } catch (err) {
      reject({ status: 400, message: err.message });
    }
  });
};

const deleteBillPayment = (cardId, paymentId) => {
  return new Promise(async (resolve, reject) => {
    try {
      const card = await CreditCard.findById(cardId);
      if (!card) return reject({ status: 404, message: "Card not found" });

      const payment = card.billPayments.id(paymentId);
      if (payment) {
        const pDate = payment.date ? new Date(payment.date) : new Date();
        const pAmount = payment.amount;

        // Cascade delete corresponding HomeExpense
        try {
          const HomeExpense = require("../models/HomeExpense");
          let deletedExp = null;
          if (payment.expenseId) {
            deletedExp = await HomeExpense.findByIdAndDelete(payment.expenseId);
          }
          if (!deletedExp) {
            const targetDate = dayjs(pDate).startOf("day").toDate();
            const nextDay = dayjs(pDate).endOf("day").toDate();
            deletedExp = await HomeExpense.findOneAndDelete({
              creditCardId: card._id,
              amount: pAmount,
              category: "credit_card_bill",
              date: { $gte: targetDate, $lte: nextDay },
            });
          }
          // If paid via CC Loan, also remove the corresponding withdrawal from CCLoan
          if (payment.paidFrom === "cc_loan") {
            const ccAccount = payment.ccLoanId
              ? await CCLoan.findById(payment.ccLoanId)
              : await CCLoan.findOne({
                  $or: [
                    ...(deletedExp ? [{ "withdrawals.expenseId": deletedExp._id }] : []),
                    { "withdrawals.amount": Number(pAmount) },
                  ],
                });
            if (ccAccount) {
              const wdIdx = ccAccount.withdrawals.findIndex(
                (w) =>
                  (deletedExp && w.expenseId && String(w.expenseId) === String(deletedExp._id)) ||
                  (Number(w.amount) === Number(pAmount) && dayjs(w.date).isSame(dayjs(pDate), "day"))
              );
              if (wdIdx > -1) {
                ccAccount.withdrawals.splice(wdIdx, 1);
                await ccAccount.save();
              }
            }
          }
        } catch (hErr) {
          console.error("Failed to delete matching HomeExpense/CCLoan on CC bill payment delete:", hErr);
        }

        revertCardSettlementOnDelete(card, pAmount);
        card.billPayments.pull(paymentId);
      }

      await card.save();
      resolve(card);
    } catch (err) {
      reject({ status: 400, message: err.message });
    }
  });
};

// Get all transactions across all cards (for global view)
const getAllTransactions = (query = {}) => {
  return new Promise(async (resolve, reject) => {
    try {
      const cards = await CreditCard.find();
      let allTxns = [];

      cards.forEach((card) => {
        card.transactions.forEach((txn) => {
          allTxns.push({
            _id: txn._id,
            cardId: card._id,
            cardName: card.cardName,
            last4Digits: card.last4Digits,
            date: txn.date,
            description: txn.description,
            amount: txn.amount,
            category: txn.category,
            notes: txn.notes || "",
            isSettled: txn.isSettled,
          });
        });
      });

      // Sort by date descending
      allTxns.sort((a, b) => new Date(b.date) - new Date(a.date));

      // Filter by date range if provided
      if (query.startDate) {
        allTxns = allTxns.filter((t) => new Date(t.date) >= new Date(query.startDate));
      }
      if (query.endDate) {
        allTxns = allTxns.filter((t) => new Date(t.date) <= new Date(query.endDate));
      }

      resolve(allTxns);
    } catch (err) {
      reject({ status: 500, message: err.message });
    }
  });
};

// --- Bill Payment operations ---

const addBillPayment = (cardId, paymentData) => {
  return new Promise(async (resolve, reject) => {
    try {
      const card = await CreditCard.findById(cardId);
      if (!card) return reject({ status: 404, message: "Card not found" });

      const txDate = paymentData.date ? new Date(paymentData.date) : new Date();
      const totalAmount = Number(paymentData.amount) || 0;
      const paidFrom = paymentData.paidFrom || "bank_account";
      const notes = (paymentData.notes || "").trim();

      let ccAccount = null;
      if (paidFrom === "cc_loan") {
        const loanId = paymentData.ccLoanId?._id || paymentData.ccLoanId;
        ccAccount = loanId ? await CCLoan.findById(loanId) : await CCLoan.findOne();
      }

      // Sync to HomeExpense first so expenseId can be linked cleanly
      let savedExpense = null;
      try {
        const HomeExpense = require("../models/HomeExpense");
        const sourceLabel =
          paidFrom === "home_cash"
            ? "Home Cash"
            : paidFrom === "cc_loan"
            ? `CC Loan${ccAccount ? ` (${ccAccount.accountName})` : ""}`
            : "Bank Account";

        savedExpense = await HomeExpense.create({
          description: `Credit Card Bill: ${card.cardName} (Ending ${card.last4Digits})`,
          amount: totalAmount,
          date: txDate,
          category: "credit_card_bill",
          paymentSource: paidFrom,
          creditCardId: card._id,
          ccLoanId: ccAccount?._id || undefined,
          sourceTag: "direct",
          notes: notes || `Bill payment from ${sourceLabel}`,
        });
      } catch (hErr) {
        console.error("Failed to sync CC bill payment to HomeExpense:", hErr);
      }

      // If paid via CC Loan, record a withdrawal on the CC Loan account
      if (paidFrom === "cc_loan" && ccAccount) {
        try {
          ccAccount.withdrawals.push({
            date: txDate,
            amount: totalAmount,
            description: `CC Bill: ${card.cardName} (•••• ${card.last4Digits})`,
            category: "credit_card_bill",
            notes: notes || `Paid Credit Card bill from ${ccAccount.accountName}`,
            expenseId: savedExpense?._id || undefined,
            isRepaid: false,
          });
          await ccAccount.save();
        } catch (loanErr) {
          console.error("Failed to record CC Loan withdrawal on CC bill payment:", loanErr);
        }
      }

      card.billPayments.push({
        date: txDate,
        amount: totalAmount,
        paidFrom,
        ccLoanId: ccAccount?._id || null,
        expenseId: savedExpense?._id || null,
        notes,
      });

      // Mark unsettled transactions up to (payment amount + unapplied cashback) as settled
      settleCardTransactionsWithPayment(card, totalAmount);

      await card.save();

      resolve(card);
    } catch (err) {
      reject({ status: 400, message: err.message });
    }
  });
};

// --- Cashback operations ---

const addCashback = (cardId, cashbackData) => {
  return new Promise(async (resolve, reject) => {
    try {
      const card = await CreditCard.findById(cardId);
      if (!card) return reject({ status: 404, message: "Card not found" });

      const amount = Number(cashbackData.amount) || 0;
      if (amount <= 0) {
        return reject({ status: 400, message: "Cashback amount must be greater than 0" });
      }

      card.cashbacks.push({
        date: cashbackData.date ? new Date(cashbackData.date) : new Date(),
        amount,
        description: (cashbackData.description || "Cashback Credit").trim(),
        notes: (cashbackData.notes || "").trim(),
        isApplied: false,
      });

      await card.save();
      resolve(card);
    } catch (err) {
      reject({ status: 400, message: err.message });
    }
  });
};

const deleteCashback = (cardId, cashbackId) => {
  return new Promise(async (resolve, reject) => {
    try {
      const card = await CreditCard.findById(cardId);
      if (!card) return reject({ status: 404, message: "Card not found" });

      card.cashbacks.pull(cashbackId);
      await card.save();
      resolve(card);
    } catch (err) {
      reject({ status: 400, message: err.message });
    }
  });
};

const getCardSummary = () => {
  return new Promise(async (resolve, reject) => {
    try {
      const cards = await CreditCard.find();

      const summary = cards.map((card) => ({
        _id: card._id,
        cardName: card.cardName,
        last4Digits: card.last4Digits,
        cardType: card.cardType,
        creditLimit: card.creditLimit,
        currentOutstanding: card.currentOutstanding,
        totalTransactions: card.transactions.length,
        unsettledCount: card.transactions.filter((t) => !t.isSettled).length,
        totalBillPayments: card.billPayments.reduce((s, p) => s + (p.amount || 0), 0),
        totalCashback: (card.cashbacks || []).reduce((s, c) => s + (c.amount || 0), 0),
      }));

      const totalOutstanding = summary.reduce((s, c) => s + c.currentOutstanding, 0);
      const totalCashback = summary.reduce((s, c) => s + c.totalCashback, 0);

      resolve({ cards: summary, totalOutstanding, totalCashback });
    } catch (err) {
      reject({ status: 500, message: err.message });
    }
  });
};

module.exports = {
  getAllCards,
  getCardById,
  createCard,
  updateCard,
  deleteCard,
  addTransaction,
  deleteTransaction,
  getAllTransactions,
  addBillPayment,
  deleteBillPayment,
  addCashback,
  deleteCashback,
  getCardSummary,
  settleCardTransactionsWithPayment,
  revertCardSettlementOnDelete,
};
