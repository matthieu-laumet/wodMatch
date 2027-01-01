require('dotenv').config();
const express = require("express");
const app = express();
let session = require('express-session');
app.set('trust proxy', 1);
const bodyParser = require('body-parser');
const cors = require('cors');
const corsOptions = require('./config/corsOptions');
const cookieParser = require('cookie-parser');
const credentials = require('./middleware/credentials');
const { initSocket } = require('./src/socket');

const MINUTE = 60 * 1000;
const http = require('http');
const server = http.createServer(app);
const apiKeyMiddleware = require('./middleware/apiKeyForNoOriginReq');
const { Scheduler } = require('./src/models/Scheduler');
const { expireProposalsService } = require('./src/services/expireProposals.service');

app.use(credentials);
app.use(cors(corsOptions))  // pour bloquer les requetes CORS
app.use(apiKeyMiddleware)   // pour permettre les Requetes sans origin de provenant de ios / android de passer
  
app.use(bodyParser.urlencoded({ extended: true }))

app.use(express.json({ limit: '50mb' }));
app.use(cookieParser());
app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  unset: 'destroy',
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'None',
    httpOnly: true
  }
}));


app.use('/api/competitions', require('./src/routes/competitionsRoutes'));
app.use('/api/conversations', require('./src/routes/conversations.routes'));
app.use('/api/images', require('./src/routes/imagesRoutes'));
app.use('/api/feed', require('./src/routes/feedRoutes'));
app.use('/api/funReps', require('./src/routes/funRepsRoutes'));
app.use('/api/levels', require('./src/routes/levelsRoutes'));
app.use('/api/likes', require('./src/routes/likesRoutes'));
app.use('/api/searchModes', require('./src/routes/searchModesRoutes'));
app.use('/api/skills', require('./src/routes/skillsRoutes'));
app.use('/api/swipes', require('./src/routes/swipeRoutes'));
app.use('/api/users', require('./src/routes/usersRoutes'));

app.get('/api', (req, res) => {
  res.sendStatus(200);  // Renvoie uniquement le statut 200
});

initSocket(server);

const scheduler = new Scheduler()
  .add('expireProposals', 5 * MINUTE, expireProposalsService);

const PORT = process.env.PORT || 5001;
server.listen(PORT, () => {
  console.log(`serveur has started on port ${PORT}`);
  scheduler.start();
});

module.exports = app;