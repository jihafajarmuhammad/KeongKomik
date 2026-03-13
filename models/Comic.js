const mongoose = require('mongoose');

const comicSchema = new mongoose.Schema({
    title: { type: String, required: true },
    description: { type: String, required: true },
    genre: { type: [String], required: true, default: ['Other'] },
    coverImage: { type: String, required: true },
    pages: [{ type: String, required: true }],
    uploader: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Comic', comicSchema);