const mongoose = require("mongoose");

const sipAllocationSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  amount: { type: Number, required: true, min: 0 },
  category: {
    type: String,
    enum: ["Mutual Fund", "Gold SIP", "RD / FD", "PPF / LIC", "SIP", "Other"],
    default: "SIP",
  },
  notes: { type: String, default: "" },
});

const sipSplitSchema = new mongoose.Schema(
  {
    month: { type: String, required: true, unique: true }, // Format: "YYYY-MM"
    allocations: [sipAllocationSchema],
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("SipSplit", sipSplitSchema);
