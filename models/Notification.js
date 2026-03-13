const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
    recipientEmail: {type: String, required: true},
    type: { type: String, required: true},
    message: { type: String, required: true},
    link: {type: String, required: true},
    isRead: {type: Boolean, required: false},
    createdAt: { type: Date, default: Date.now}
});

module.exports = mongoose.model('Notification', notificationSchema);