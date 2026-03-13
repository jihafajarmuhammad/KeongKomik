const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    username: { type: String, unique: true, sparse: true },
    profilePicture: { type: String, default: '/uploads/default-avatar.png' },
    bio: { type: String, default: 'No bio yet.' }
});

module.exports = mongoose.model('User', userSchema);