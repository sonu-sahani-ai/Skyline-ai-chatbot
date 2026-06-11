const mongoose = require("mongoose");

const LeadSchema = new mongoose.Schema({
  name: String,
  phone: String,
  interest: String,
  status: {
    type: String,
    default: "New"
  },
  notes: {
    type: String,
    default: ""
  },
  timestamp: {
    type: Date,
    default: Date.now
  }
});

module.exports = mongoose.model(
  "Lead",
  LeadSchema
);