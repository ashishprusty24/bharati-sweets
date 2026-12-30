const express = require("express");
const router = express.Router();
const dashboardController = require("../controllers/dashboard-controller");

router.get("/summary", async (req, res) => {
  try {
    const { period, startDate, endDate } = req.query;
    const data = await dashboardController.getSummaryData(period, startDate, endDate);
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get("/sales", async (req, res) => {
  try {
    const { period, startDate, endDate, compMode } = req.query;
    const data = await dashboardController.getSalesData(period, startDate, endDate, compMode);
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});


router.get("/expenses", async (req, res) => {
  try {
    const { period, startDate, endDate } = req.query;
    const data = await dashboardController.getExpensesData(period, startDate, endDate);
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get("/popular-products", async (req, res) => {
  try {
    const data = await dashboardController.getPopularProducts();
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get("/pending-orders", async (req, res) => {
  try {
    const data = await dashboardController.getPendingOrders();
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get("/upcoming-reminders", async (req, res) => {
  try {
    const data = await dashboardController.getUpcomingReminders();
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get("/financial-health", async (req, res) => {
  try {
    const data = await dashboardController.getFinancialHealthData();
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get("/investments", async (req, res) => {
  try {
    const { period, startDate, endDate } = req.query;
    const data = await dashboardController.getInvestmentsData(period, startDate, endDate);
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.get("/sip-splits", async (req, res) => {
  try {
    const { month } = req.query;
    const data = await dashboardController.getSipSplits(month);
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.post("/sip-splits", async (req, res) => {
  try {
    const data = await dashboardController.saveSipSplit(req.body);
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

router.delete("/sip-splits/:month", async (req, res) => {
  try {
    const data = await dashboardController.deleteSipSplit(req.params.month);
    res.json(data);
  } catch (err) {
    res.status(err.status || 500).json({ message: err.message });
  }
});

module.exports = router;
