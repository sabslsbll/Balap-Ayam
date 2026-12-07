
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
    getDatabase
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

import {
    getAuth,
    signInAnonymously
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

const firebaseConfig = {
    apiKey: "AIzaSyCBpKun9CgQX7eRzEFSgHEAAvGN4pGH3z0",
    authDomain: "balap-ayam-b7338.firebaseapp.com",

    // GANTI DENGAN URL REALTIME DATABASE MILIKMU
    databaseURL: "https://balap-ayam-b7338-default-rtdb.firebaseio.com/",

    projectId: "balap-ayam-b7338",
    storageBucket: "balap-ayam-b7338.firebasestorage.app",
    messagingSenderId: "185136600722",
    appId: "1:185136600722:web:0a6b6ae05542384a9db84b"
};

const app = initializeApp(firebaseConfig);

export const db = getDatabase(app);
export const auth = getAuth(app);

// Login anonim
export const authReady = signInAnonymously(auth);
