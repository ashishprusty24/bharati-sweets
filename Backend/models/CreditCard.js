const mongoose = require("mongoose");

const transactionSchema = new mongoose.Schema({
  date: { type: Date, required: true },
  description: { type: String, required: true },
  amount: { type: Number, required: true },
  category: {
    type: String,
    default: "other",
  },
  notes: { type: String, default: "" },
  expenseId: { type: mongoose.Schema.Types.ObjectId, ref: "HomeExpense" },
  isSettled: { type: Boolean, default: false },
});

const billPaymentSchema = new mongoose.Schema({
  date: { type: Date, required: true },
  amount: { type: Number, required: true },
  paidFrom: {
    type: String,
    enum: ["home_cash", "bank_account", "cc_loan"],
    default: "home_cash",
  },
  ccLoanId: { type: mongoose.Schema.Types.ObjectId, ref: "CCLoan", default: null },
  expenseId: { type: mongoose.Schema.Types.ObjectId, ref: "HomeExpense", default: null },
  notes: { type: String, default: "" },
});

const cashbackSchema = new mongoose.Schema({
  date: { type: Date, required: true },
  amount: { type: Number, required: true },
  description: { type: String, default: "Cashback Credit" },
  notes: { type: String, default: "" },
  isApplied: { type: Boolean, default: false },
});

const creditCardSchema = new mongoose.Schema(
  {
    cardName: { type: String, required: true },
    last4Digits: { type: String, required: true },
    cardType: {
      type: String,
      enum: ["visa", "mastercard", "rupay", "amex"],
      default: "visa",
    },
    creditLimit: { type: Number, default: 0 },
    transactions: [transactionSchema],
    billPayments: [billPaymentSchema],
    cashbacks: [cashbackSchema],
  },
  { timestamps: true }
);

// Virtual: current outstanding = sum of unsettled transactions minus unapplied cashback credits
creditCardSchema.virtual("currentOutstanding").get(function () {
  const unsettledTxns = (this.transactions || [])
    .filter((t) => !t.isSettled)
    .reduce((sum, t) => sum + (t.amount || 0), 0);
  const unappliedCashbacks = (this.cashbacks || [])
    .filter((c) => !c.isApplied)
    .reduce((sum, c) => sum + (c.amount || 0), 0);
  return Math.max(0, unsettledTxns - unappliedCashbacks);
});

creditCardSchema.virtual("totalCashback").get(function () {
  return (this.cashbacks || []).reduce((sum, c) => sum + (c.amount || 0), 0);
});

// Ensure virtuals appear in JSON
creditCardSchema.set("toJSON", { virtuals: true });
creditCardSchema.set("toObject", { virtuals: true });

module.exports = mongoose.model("CreditCard", creditCardSchema);
