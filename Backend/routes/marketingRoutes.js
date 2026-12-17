const express = require("express");
const router = express.Router();
const marketingController = require("../controllers/marketingController");

// Templates
router.get("/templates", marketingController.getTemplates);
router.post("/templates", marketingController.createTemplate);
router.delete("/templates/:id", marketingController.deleteTemplate);

// Stats
router.get("/stats", marketingController.getStats);

// Campaigns
router.get("/campaigns", marketingController.getCampaigns);
router.post("/campaigns", marketingController.createCampaign);
router.post("/campaigns/:id/send", marketingController.sendCampaignNow);
router.delete("/campaigns/:id", marketingController.deleteCampaign);

module.exports = router;
