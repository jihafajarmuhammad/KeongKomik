require('dotenv').config();
const fs = require('fs');
const express = require('express');
const session = require('express-session');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const nodemailer = require('nodemailer');
const User = require('./models/User');
const multer = require('multer');
const path = require('path');
const Comic = require('./models/Comic');
const Comment = require('./models/Comment');
const Notification = require('./models/Notification');
const { type } = require('os');

const app = express()
const PORT = process.env.PORT || 5000;
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, 'public/uploads');
    }, filename: (req, file, cb) => {
        cb(null, Date.now() + path.extname(file.originalname));
    }
});
const upload = multer({ storage: storage });

app.set('view engine', 'ejs');
app.use(express.static('public'))
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(session({
    secret: 'keongkomik_secret_key',
    resave: false,
    saveUninitialized: false
}));

const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
    },
});

app.get('/upload', (req, res) => {
    if (!req.session.user) {
        return res.redirect('/login');
    } res.render('upload', { user: req.session.user })
})

app.get('/', async (req, res) => {
    try {
        const selectedGenre = req.query.genre;
        let dbQuery = {};

        if (selectedGenre) {
            dbQuery.genre = selectedGenre;
        }
        const comics = await Comic.find(dbQuery).sort({ createdAt: -1 });
        res.render('index', {
            user: req.session.user,
            comics: comics,
            selectedGenre: selectedGenre
        });

    } catch (error) {
        console.error(error);
        res.render('error', {
            errorMessage: 'Could not load comics.',
            returnLink: '/'
        });
    }
});

app.get('/search', async (req, res) => {
    try {
        const searchQuery = req.query.q;

        if (!searchQuery) return res.redirect('/');

        const results = await Comic.find({
            title: { $regex: searchQuery, $options: 'i' }
        }).sort({ createdAt: -1 });

        res.render('search', {
            user: req.session.user,
            comics: results,
            query: searchQuery
        });

    } catch (error) {
        console.error(error);
        res.render('error', {
            errorMessage: 'Search failed, try again later',
            returnLink: '/'
        });
    }
});

app.get('/comic/:id', async (req, res) => {
    try {
        const comic = await Comic.findById(req.params.id);
        if (!comic) {
            return res.render('error', {
                errorMessage: 'Comic not found.',
                returnLink: '/'
            });
        }
        
        const uploaderAccount = await User.findOne({ email: comic.uploader});
        const uploaderName = (uploaderAccount && uploaderAccount.username) ? uploaderAccount.username : comic.uploader.split('@')[0];

        const rawComments = await Comment.find({ comicId: comic._id }).sort({ createdAt: -1 });
        const commentsWithUsernames = await Promise.all(rawComments.map(async (comment) => {
            const commenterAccount = await User.findOne({ email: comment.userEmail });
            return {
                ...comment.toObject(),
                username: comment.userName || (commenterAccount && commenterAccount.username) ? commenterAccount.username : comment.userEmail.split('@')[0]
            };
        }));

        res.render('reader', {
            user: req.session.user,
            comic: comic,
            uploaderName: uploaderName,
            comments: commentsWithUsernames
        });
    } catch (error) {
        console.error(error);
        res.render('error', {
            errorMessage: 'Invalid comic link',
            returnLink: "/"
        });
    }
});

app.post('/api/comic/:id/comment', async (req, res) => {
    try {
        if (!req.session.user) return res.redirect('/login');

        const comic = await Comic.findById(req.params.id);
        if (!comic) return res.redirect('/');

        const newComment = new Comment({
            comicId: comic._id,
            userName: req.session.user.username,
            userEmail: req.session.user.email,
            text: req.body.text
        });
        await newComment.save();

        if (comic.uploader !== req.session.user.email) {
            const newNotification = new Notification({
                recipientEmail: comic.uploader,
                type: 'new_comment',
                message: `${req.session.user.username || req.session.user.email.split('@')[0]} commented on your comic "${comic.title}`,
                link: `/comic/${comic._id}`
            });
            await newNotification.save();
                      
        }
        res.redirect(`/comic/${comic._id}`);

    } catch (error) {
        console.error(error);
        res.render('error', {
            errorMessage: "Failed to post comment",
            returnLink: `/comic/${req.params.id}`
        });
    }
});

app.get('/register', (req, res) => res.render('register'));

app.post('/api/register', async (req, res) => {
    try {
        const { email, password } = req.body;
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.render('error', {
                errorMessage: 'This email had already been used by another user',
                returnLink: '/register',
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const newUser = new User({ email, password: hashedPassword });
        await newUser.save();

        const mailOptions = {
            from: process.env.EMAIL_USER,
            to: email,
            subject: 'Welcome to KeongKomik',
            text: 'Thanks for signing up'
        };

        transporter.sendMail(mailOptions, (error, info) => {
            if (error) {
                console.error(`Email error: ${error}`);
            } else {
                console.log(`Email sent: ${info.response}`)
            }
        });
        res.render('success');
    } catch (error) {
        console.error(error);
        res.status(500).render('error');
    }
});

app.get('/login', (req, res) => {
    res.render('login');
});

app.post('/api/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        const user = await User.findOne({ email });
        if (!user) {
            return res.render('error', {
                errorMessage: "user not found",
                returnLink: '/login'
            });
        }

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.render('error', {
                errorMessage: "incorrect password",
                returnLink: '/login'
            });
        }

        req.session.user = {
            email: user.email,
            username: user.username,
            profilePicture: user.profilePicture
        };
        res.redirect('/');
    } catch (error) {
        console.error(error);
        res.status(500).render('error');
    }
});

const multiUpload = upload.fields([
    { name: 'coverImage', maxCount: 1 },
    { name: 'pages', maxCount: 500 }
]);

app.post('/api/upload', multiUpload, async (req, res) => {
    try {
        if (!req.session.user)
            return res.redirect('/login');

        console.log("Form Text Data:", req.body);
        console.log("Form File Data:", req.files);

        if (!req.files || !req.files.coverImage || !req.files.pages) {
            return res.render('error', {
                errorMessage: 'You must upload both a cover image and atleast one comic page',
                returnLink: '/uupload'
            });
        }

        const coverPath = `/uploads/${req.files.coverImage[0].filename}`;
        const pagePaths = req.files.pages.map(file => `/uploads/${file.filename}`);

        let selectedGenres = req.body.genre;
        if (!selectedGenres) selectedGenres = ['Other'];
        if (typeof selectedGenres === 'string') selectedGenres = [selectedGenres];

        const newComic = new Comic({
            title: req.body.title,
            description: req.body.description,
            genre: selectedGenres,
            coverImage: coverPath,
            pages: pagePaths,
            uploader: req.session.user.email
        });
        await newComic.save();
        res.redirect('/');
    } catch (error) {
        console.error(error);
        res.render('error', {
            errorMessage: 'Failed to upload comic, try again',
            returnLink: '/upload'
        });
    }
});

app.get('/my-comics', async (req, res) => {
    try {
        if (!req.session.user) return res.redirect('/login');
        const myComics = await Comic.find({
            uploader: req.session.user.email
        }).sort({ createdAt: -1 });

        res.render('my-comics', { user: req.session.user, comics: myComics });
    } catch (error) {
        console.error(error);
        res.render('error', {
            errorMessage: 'Could not load your Comics, try again later',
            returnLink: '/'
        });
    }
});

app.get('/my-account', async (req, res) => {
    try {
        if (!req.session.user) return res.redirect('/login');

        const user = await User.findOne({ email: req.session.user.email });
        if (!user) {
            return res.redirect('/logout');
        }

        res.render('my-account', {
            user: req.session.user,
            profileData: user
        });
    } catch (error) {
        console.error(error);
        res.render('error', {
            errorMessage: 'Could not load profile.',
            returnLink: '/'
        });
    }
});

app.post('/api/profile/update', upload.single('profilePicture'), async (req, res) => {
    try {
        if (!req.session.user) return res.redirect('/login');

        const { username, bio } = req.body;
        const user = await User.findOne({ email: req.session.user.email });

        if (!user) return res.redirect('/login');

        if (username && username !== user.username) {
            const existingUser = await User.findOne({ username });
            if (existingUser) {
                return res.render('error', {
                    errorMessage: 'Username already taken',
                    returnLink: '/my-account'
                });
            }
            user.username = username;
            req.session.user.username = username;
        }

        user.bio = bio;

        if (req.file) {
            // Delete old profile picture if it's not the default
            if (user.profilePicture && user.profilePicture !== '/uploads/default-avatar.png') {
                const oldImagePath = path.join(__dirname, 'public', user.profilePicture);
                if (fs.existsSync(oldImagePath)) {
                    fs.unlinkSync(oldImagePath);
                }
            }
            const newImagePath = '/uploads/' + req.file.filename;
            user.profilePicture = newImagePath;
            req.session.user.profilePicture = newImagePath;
        }

        await user.save();
        res.redirect('/my-account');

    } catch (error) {
        console.error(error);
        res.render('error', {
            errorMessage: 'Failed to update profile',
            returnLink: '/my-account'
        });
    }
});

app.get('/edit/:id', async (req, res) => {
    try {
        if (!req.session.user) return res.redirect('/login');

        const comic = await Comic.findById(req.params.id);
        if (!comic) return res.render('error', {
            errorMessage: 'Comic not found.',
            returnLink: '/my-comics'
        });
        res.render('edit', {
            user: req.session.user,
            comic: comic
        });

    } catch (error) {
        console.error(error);
        res.render('error', {
            errorMessage: 'Invalid comic ID.',
            returnLink: '/my-comics'
        });
    }
});

app.post('/api/comic/:id/edit', upload.array('newPages', 100), async (req, res) => {
    try {
        if (!req.session.user) return res.redirect('/login');

        const comic = await Comic.findById(req.params.id);
        if (!comic) return res.render('error', {
            errorMessage: 'Comic not found',
            returnLink: '/my-comics'
        });
        if (comic.uploader !== req.session.user.email) {
            return res.render('error', {
                errorMessage: 'Unauthorized',
                returnLink: '/my-comics'
            });
        }

        comic.title = req.body.title;
        comic.description = req.body.description;

        let editedGenres = req.body.genre;
        if (!editedGenres) editedGenres = ['Other'];
        if (typeof editedGenres === 'string') editedGenres = [editedGenres];

        comic.genre = editedGenres;

        let pagesToDelete = req.body.deletePages;
        if (pagesToDelete) {
            if (typeof pagesToDelete === 'string') {
                pagesToDelete = [pagesToDelete];
            }
            pagesToDelete.forEach(pagePath => {
                const fullPath = path.join(__dirname, 'public', pagePath);
                if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
            });
            comic.pages = comic.pages.filter(page => !pagesToDelete.includes(page));
        }

        if (req.files && req.files.length > 0) {
            const newPagePaths = req.files.map(file => '/uploads/' + file.filename);
            comic.pages.push(...newPagePaths);
        }

        await comic.save()
        res.redirect('/my-comics');

    } catch (error) {
        console.error(error);
        res.render('error', {
            errorMessage: 'Failed to upload comics',
            returnLink: '/my-comics'
        });
    }
});

app.post('/api/comic/:id/delete', async (req, res) => {
    try {
        if (!req.session.user) return res.redirect('/login');

        const comic = await Comic.findById(req.params.id);
        if (!comic) {
            return res.render('error', {
                errorMessage: 'Comic not found',
                returnLink: '/'
            });
        }
        if (comic.uploader !== req.session.user.email) {
            return res.render('error', {
                errorMessage: 'you do not have permission to delete this comic',
                returnLink: '/'
            });
        }
        const coverPath = path.join(__dirname, 'public', comic.coverImage);
        if (fs.existsSync(coverPath)) fs.unlinkSync(coverPath);

        comic.pages.forEach(page => {
            const pagePath = path.join(__dirname, 'public', page);
            if (fs.existsSync(pagePath)) fs.unlinkSync(pagePath);
        });

        await Comic.findByIdAndDelete(req.params.id);
        res.redirect('/');

    } catch (error) {
        console.error(error);
        res.render('error', {
            errorMessage: 'Failed to delete comic',
            returnLink: '/'
        });
    }
});

app.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/');
});

app.use((req, res) => {
    res.status(404).render('404');
});

mongoose.connect(process.env.MONGO_URI).then(async() => {
    console.log('Connected to MongoDB');

    try {
        await Comment.collection.dropIndex('userName_1');
        console.log('success');
    } catch (e) {

    }

    app.listen(PORT, () => console.log(`Server is running on http://localhost:${PORT}`));
}).catch((err) => console.error('MongoDB connection error:', err));

