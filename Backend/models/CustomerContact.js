const mongoose = require("mongoose");

const customerContactSchema = new mongoose.Schema(
  {
    customerName: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true, unique: true },
    segment: {
      type: String,
      enum: ["Regular", "VIP", "Frequent", "Wholesale"],
      default: "Regular",
    },
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("CustomerContact", customerContactSchema);
