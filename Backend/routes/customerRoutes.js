const express = require("express");
const router = express.Router();
const EventOrder = require("../models/EventOrder");
const RegularOrder = require("../models/RegularOrder");
const CustomerCredit = require("../models/CustomerCredit");
const CustomerContact = require("../models/CustomerContact");

const normalizePhoneKey = (phone = "") => {
  const digits = String(phone).replace(/\D/g, "");
  if (!digits || digits.length < 7) return "";
  return digits.length >= 10 ? digits.slice(-10) : digits;
};

// GET /api/customers — unique customers deduplicated by normalized phone, sorted by most recent
router.get("/", async (req, res) => {
  try {
    const [eventCustomers, regularCustomers, creditCustomers, manualContacts] = await Promise.all([
      EventOrder.aggregate([
        {
          $group: {
            _id: "$phone",
            customerName: { $last: "$customerName" },
            phone: { $last: "$phone" },
            lastOrderDate: { $max: "$createdAt" },
            orderCount: { $sum: 1 },
            totalSpent: { $sum: "$totalAmount" },
          },
        },
      ]),
      RegularOrder.aggregate([
        {
          $group: {
            _id: "$phone",
            customerName: { $last: "$customerName" },
            phone: { $last: "$phone" },
            lastOrderDate: { $max: "$createdAt" },
            orderCount: { $sum: 1 },
            totalSpent: { $sum: "$payment.amount" },
          },
        },
      ]),
      CustomerCredit.find({ phone: { $exists: true, $nin: ["", "N/A"] } }).lean(),
      CustomerContact.find().lean(),
    ]);

    const mergedMap = {};
    const bigEventPhones = new Set(
      eventCustomers
        .filter((c) => c.totalSpent > 10000)
        .map((c) => normalizePhoneKey(c.phone))
        .filter(Boolean)
    );

    const upsertContact = (rawPhone, name, lastDate, orders = 0, spent = 0, extra = {}) => {
      const key = normalizePhoneKey(rawPhone);
      if (!key) return;
      if (!mergedMap[key]) {
        mergedMap[key] = {
          phone: key,
          customerName: name || "Customer",
          lastOrderDate: lastDate || new Date(0),
          orderCount: orders,
          totalSpent: spent,
          ...extra,
        };
      } else {
        mergedMap[key].orderCount += orders;
        mergedMap[key].totalSpent += spent;
        if (lastDate && new Date(lastDate) > new Date(mergedMap[key].lastOrderDate)) {
          mergedMap[key].lastOrderDate = lastDate;
          if (name) mergedMap[key].customerName = name;
        }
        if (extra.manualId) mergedMap[key].manualId = extra.manualId;
        if (extra.manualSegment) mergedMap[key].manualSegment = extra.manualSegment;
      }
    };

    eventCustomers.forEach((c) => upsertContact(c.phone, c.customerName, c.lastOrderDate, c.orderCount, c.totalSpent));
    regularCustomers.forEach((c) => upsertContact(c.phone, c.customerName, c.lastOrderDate, c.orderCount, c.totalSpent));
    creditCustomers.forEach((c) => upsertContact(c.phone, c.customerName, c.updatedAt || c.createdAt, 0, 0));
    manualContacts.forEach((c) =>
      upsertContact(c.phone, c.customerName, c.updatedAt || c.createdAt, 0, 0, {
        manualId: c._id,
        manualSegment: c.segment,
        notes: c.notes || "",
      })
    );

    // Compute segments and tags
    const now = new Date();
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);

    const customers = Object.values(mergedMap)
      .map((c) => {
        const tags = [];
        let segment = c.manualSegment || "Regular";

        if (c.totalSpent > 50000 || c.orderCount > 20) {
          segment = "VIP";
          tags.push("VIP");
        } else if (c.orderCount > 5) {
          segment = "Frequent";
          tags.push("Frequent Buyer");
        }

        if (bigEventPhones.has(c.phone)) {
          if (segment === "Regular") segment = "Wholesale";
          tags.push("Wholesale");
        }

        if (c.orderCount > 0 && c.lastOrderDate && new Date(c.lastOrderDate) < ninetyDaysAgo) {
          if (segment === "Regular") segment = "Inactive";
          tags.push("Inactive");
        }

        if (c.manualId && tags.length === 0) {
          tags.push(c.manualSegment || "Walk-in");
        }

        return { ...c, segment, tags };
      })
      .sort((a, b) => new Date(b.lastOrderDate) - new Date(a.lastOrderDate));

    res.json(customers);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST /api/customers — add a manual walk-in / VIP customer contact
router.post("/", async (req, res) => {
  try {
    const customerName = String(req.body.customerName || "").trim();
    const phone = normalizePhoneKey(req.body.phone);
    if (!customerName || !phone || phone.length < 10) {
      return res.status(400).json({ message: "Valid customer name and 10-digit phone number are required." });
    }
    const contact = await CustomerContact.findOneAndUpdate(
      { phone },
      {
        customerName,
        phone,
        segment: req.body.segment || "Regular",
        notes: req.body.notes || "",
      },
      { upsert: true, new: true, runValidators: true }
    );
    res.status(201).json(contact);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE /api/customers/:id — delete a manual contact
router.delete("/:id", async (req, res) => {
  try {
    const deleted = await CustomerContact.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: "Contact not found" });
    res.json({ message: "Contact deleted" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
