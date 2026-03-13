const mongoose = require('mongoose');

const commentSchema = new mongoose.Schema({
    comicId: { type: mongoose.Schema.Types.ObjectId, ref: 'Comic', required: true},
    userEmail: { type: String, required: true},
    userName: { type: String },
    text: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Comment', commentSchema);