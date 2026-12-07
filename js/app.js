
import { db, auth, authReady } from "./firebase.js";
import { questions } from "./questions.js";

import {
    ref,
    set,
    get,
    update,
    onValue,
    runTransaction
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";


// ========================================
// 1. VARIABEL UTAMA
// ========================================

const $ = (id) => document.getElementById(id);

let roomCode = "";
let currentRoom = null;
let currentRole = "";
let selectedChicken = "🐔";
let stopRoomListener = null;


// ========================================
// 2. DAFTAR HALAMAN
// ========================================

const screens = [
    "homeScreen",
    "hostScreen",
    "joinScreen",
    "lobbyScreen",
    "gameScreen",
    "resultScreen"
];

function showScreen(screenId) {
    screens.forEach(id => {
        $(id).classList.add("hidden");
    });

    $(screenId).classList.remove("hidden");
    $("message").textContent = "";
}

function showMessage(message) {
    $("message").textContent = message;
}


// ========================================
// 3. FUNGSI BANTU
// ========================================

function generateRoomCode() {
    const characters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    let code = "";

    for (let i = 0; i < 6; i++) {
        code += characters[
            Math.floor(Math.random() * characters.length)
        ];
    }

    return code;
}

function getPlayers(players = {}) {
    return Object.entries(players).map(([uid, player]) => ({
        uid,
        ...player
    }));
}

function sortPlayers(players) {
    return [...players].sort((a, b) => {
        if ((b.score || 0) !== (a.score || 0)) {
            return (b.score || 0) - (a.score || 0);
        }

        if ((b.progress || 0) !== (a.progress || 0)) {
            return (b.progress || 0) - (a.progress || 0);
        }

        return a.name.localeCompare(b.name);
    });
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}


// ========================================
// 4. MENDENGARKAN PERUBAHAN ROOM
// ========================================

function listenToRoom(code) {
    if (stopRoomListener) {
        stopRoomListener();
    }

    roomCode = code;

    const roomRef = ref(db, `rooms/${code}`);

    stopRoomListener = onValue(
        roomRef,
        snapshot => {
            if (!snapshot.exists()) {
                currentRoom = null;
                showMessage("Room tidak ditemukan atau sudah dihapus.");
                return;
            }

            currentRoom = snapshot.val();

            renderRoom();
        },
        error => {
            showMessage("Gagal membaca room: " + error.message);
        }
    );
}


// ========================================
// 5. MEMILIH PERAN
// ========================================

$("hostButton").onclick = () => {
    currentRole = "host";
    showScreen("hostScreen");
};

$("studentButton").onclick = () => {
    currentRole = "student";
    showScreen("joinScreen");
};

document.querySelectorAll(".backButton").forEach(button => {
    button.onclick = () => {
        showScreen("homeScreen");
    };
});


// ========================================
// 6. MEMILIH KARAKTER AYAM
// ========================================

document.querySelectorAll(".chicken-choice").forEach(button => {
    button.onclick = () => {
        document.querySelectorAll(".chicken-choice").forEach(item => {
            item.classList.remove("selected");
        });

        button.classList.add("selected");

        selectedChicken = button.dataset.chicken;
    };
});


// ========================================
// 7. GURU MEMBUAT ROOM
// ========================================

$("createRoomButton").onclick = async () => {
    try {
        await authReady;

        $("createRoomButton").disabled = true;

        let code;
        let created = false;

        // Coba membuat kode room yang belum digunakan
        for (let attempt = 0; attempt < 10; attempt++) {
            code = generateRoomCode();

            const roomRef = ref(db, `rooms/${code}`);

            const result = await runTransaction(
                roomRef,
                existingRoom => {
                    if (existingRoom !== null) {
                        return;
                    }

                    return {
                        hostId: auth.currentUser.uid,
                        status: "lobby",
                        currentQuestion: 0,
                        createdAt: Date.now(),
                        players: {}
                    };
                }
            );

            if (result.committed) {
                created = true;
                break;
            }
        }

        if (!created) {
            throw new Error("Tidak berhasil membuat kode room. Coba lagi.");
        }

        currentRole = "host";

        $("hostRoomInfo").classList.remove("hidden");

        $("roomCodeDisplay").textContent = code;

        listenToRoom(code);

    } catch (error) {
        showMessage("Gagal membuat room: " + error.message);
        console.error(error);
    } finally {
        $("createRoomButton").disabled = false;
    }
};


// ========================================
// 8. SISWA BERGABUNG KE ROOM
// ========================================

$("joinRoomButton").onclick = async () => {
    try {
        await authReady;

        const name = $("playerName").value.trim();

        const code = $("roomCodeInput")
            .value.trim()
            .toUpperCase();

        if (!name || !code) {
            showMessage("Nama dan kode room wajib diisi.");
            return;
        }

        if (name.length > 25) {
            showMessage("Nama maksimal 25 karakter.");
            return;
        }

        if (!/^[A-Z0-9]{6}$/.test(code)) {
            showMessage("Kode room harus terdiri dari 6 karakter.");
            return;
        }

        $("joinRoomButton").disabled = true;

        const uid = auth.currentUser.uid;

        const roomRef = ref(db, `rooms/${code}`);

        const roomSnapshot = await get(roomRef);

        if (!roomSnapshot.exists()) {
            throw new Error("Kode room tidak ditemukan.");
        }

        const room = roomSnapshot.val();

        if (room.status !== "lobby") {
            throw new Error("Permainan sudah dimulai.");
        }

        const playerRef = ref(
            db,
            `rooms/${code}/players/${uid}`
        );

        // Simpan data siswa menggunakan transaksi
        const result = await runTransaction(
            playerRef,
            existingPlayer => {
                if (existingPlayer !== null) {
                    return existingPlayer;
                }

                return {
                    name: name,
                    chicken: selectedChicken,
                    score: 0,
                    progress: 0,
                    answeredQuestion: -1,
                    lastAnswerCorrect: null,
                    joinedAt: Date.now()
                };
            }
        );

        if (!result.committed) {
            throw new Error("Gagal mendaftarkan pemain.");
        }

        currentRole = "student";

        listenToRoom(code);

    } catch (error) {
        showMessage(error.message);
        console.error(error);
    } finally {
        $("joinRoomButton").disabled = false;
    }
};


// ========================================
// 9. MENAMPILKAN DATA ROOM
// ========================================

function renderRoom() {
    if (!currentRoom) return;

    const players = getPlayers(currentRoom.players || {});

    if (currentRoom.status === "lobby") {
        if (currentRole === "host") {
            showScreen("hostScreen");

            $("hostRoomInfo").classList.remove("hidden");

            $("roomCodeDisplay").textContent = roomCode;

            $("hostPlayerList").innerHTML =
                renderPlayerList(players);

            $("startGameButton").disabled =
                players.length === 0;

        } else {
            showScreen("lobbyScreen");

            $("lobbyRoomCode").textContent =
                "Kode Room: " + roomCode;

            $("lobbyPlayerList").innerHTML =
                renderPlayerList(players);
        }
    }

    else if (currentRoom.status === "playing") {
        showScreen("gameScreen");
        renderGame();
    }

    else if (currentRoom.status === "finished") {
        showScreen("resultScreen");
        renderResults();
    }

    else if (currentRoom.status === "closed") {
        showMessage("Room telah ditutup oleh guru.");
        showScreen("homeScreen");
    }
}


// ========================================
// 10. DAFTAR PEMAIN
// ========================================

function renderPlayerList(players) {
    if (players.length === 0) {
        return "<p>Belum ada siswa yang bergabung.</p>";
    }

    return players.map(player => `
        <div class="player-item">
            <span>
                ${player.chicken}
                ${escapeHTML(player.name)}
            </span>

            <span>✓</span>
        </div>
    `).join("");
}


// ========================================
// 11. GURU MEMULAI PERMAINAN
// ========================================

$("startGameButton").onclick = async () => {
    try {
        await authReady;

        if (!currentRoom) return;

        if (currentRoom.hostId !== auth.currentUser.uid) {
            showMessage("Hanya guru yang dapat memulai permainan.");
            return;
        }

        const players = getPlayers(currentRoom.players || {});

        if (players.length === 0) {
            showMessage("Belum ada siswa yang bergabung.");
            return;
        }

        const roomRef = ref(db, `rooms/${roomCode}`);

        await runTransaction(roomRef, room => {
            if (!room || room.status !== "lobby") {
                return;
            }

            if (!room.players ||
                Object.keys(room.players).length === 0) {
                return;
            }

            room.status = "playing";
            room.currentQuestion = 0;
            room.startedAt = Date.now();

            return room;
        });

    } catch (error) {
        showMessage("Gagal memulai permainan: " + error.message);
    }
};


// ========================================
// 12. MENAMPILKAN PERTANYAAN
// ========================================

function renderGame() {
    if (!currentRoom) return;

    const questionIndex = currentRoom.currentQuestion;

    const question = questions[questionIndex];

    if (!question) return;

    $("questionNumber").textContent =
        `Pertanyaan ${questionIndex + 1}/${questions.length}`;

    $("gameRoomCode").textContent =
        "Room: " + roomCode;

    $("questionText").textContent = question.q;

    const uid = auth.currentUser.uid;

    const myPlayer = currentRoom.players?.[uid];

    const alreadyAnswered =
        myPlayer?.answeredQuestion === questionIndex;

    if (alreadyAnswered) {
        $("answerFeedback").textContent =
            myPlayer.lastAnswerCorrect
                ? "Benar! Ayammu maju satu langkah 🐔"
                : "Jawaban kurang tepat. Coba di soal berikutnya!";
    } else {
        $("answerFeedback").textContent =
            "Pilih jawaban yang menurutmu benar!";
    }

    $("answerChoices").innerHTML = question.a.map(
        (answer, index) => `
            <button
                class="answer-button"
                data-answer="${index}"
                ${alreadyAnswered ? "disabled" : ""}
            >
                ${String.fromCharCode(65 + index)}.
                ${escapeHTML(answer)}
            </button>
        `
    ).join("");

    document.querySelectorAll(".answer-button").forEach(button => {
        button.onclick = () => {
            submitAnswer(Number(button.dataset.answer));
        };
    });

    const isHost =
        currentRoom.hostId === auth.currentUser.uid;

    $("hostGameControls").classList.toggle(
        "hidden",
        !isHost
    );

    $("nextQuestionButton").textContent =
        questionIndex === questions.length - 1
            ? "🏁 Selesaikan Permainan"
            : "Pertanyaan Berikutnya";

    renderRace();
}


// ========================================
// 13. SISWA MENGIRIM JAWABAN
// ========================================

async function submitAnswer(answerIndex) {
    const uid = auth.currentUser.uid;

    const questionIndex = currentRoom.currentQuestion;

    const question = questions[questionIndex];

    if (!question) return;

    const playerRef = ref(
        db,
        `rooms/${roomCode}/players/${uid}`
    );

    // Cegah klik berkali-kali
    document.querySelectorAll(".answer-button").forEach(button => {
        button.disabled = true;
    });

    try {
        const result = await runTransaction(
            playerRef,
            player => {
                if (!player) return;

                // Hanya satu jawaban untuk setiap soal
                if (player.answeredQuestion === questionIndex) {
                    return;
                }

                const correct = answerIndex === question.c;

                player.answeredQuestion = questionIndex;

                player.lastAnswerCorrect = correct;

                if (correct) {
                    player.score = (player.score || 0) + 1;

                    player.progress =
                        (player.progress || 0) + 1;
                }

                return player;
            }
        );

        if (!result.committed) {
            showMessage("Jawaban sudah dikirim atau tidak dapat diproses.");
            return;
        }

        const updatedPlayer = result.snapshot.val();

        $("answerFeedback").textContent =
            updatedPlayer.lastAnswerCorrect
                ? "🎉 Jawaban benar! Ayammu maju!"
                : "Belum tepat. Semangat di soal berikutnya!";

        renderRace();

    } catch (error) {
        showMessage("Gagal mengirim jawaban: " + error.message);
        console.error(error);

        // Jika gagal, aktifkan lagi tombol jawaban
        document.querySelectorAll(".answer-button").forEach(button => {
            button.disabled = false;
        });
    }
}


// ========================================
// 14. ARENA BALAP AYAM
// ========================================

function renderRace() {
    const players = sortPlayers(
        getPlayers(currentRoom.players || {})
    );

    $("raceTrack").innerHTML = players.map(player => {
        const progress = Math.min(
            100,
            ((player.progress || 0) / questions.length) * 100
        );

        return `
            <div class="race-row">

                <div class="race-info">
                    <span>
                        ${player.chicken}
                        ${escapeHTML(player.name)}
                    </span>

                    <span>
                        ${player.score || 0} poin
                    </span>
                </div>

                <div class="race-lane">

                    <span
                        class="race-chicken"
                        style="left: calc(${progress}% - 5px)"
                    >
                        ${player.chicken}
                    </span>

                </div>

            </div>
        `;
    }).join("");
}


// ========================================
// 15. GURU PINDAH PERTANYAAN
// ========================================

$("nextQuestionButton").onclick = async () => {
    try {
        if (!currentRoom) return;

        if (currentRoom.hostId !== auth.currentUser.uid) {
            showMessage("Hanya guru yang dapat mengganti soal.");
            return;
        }

        $("nextQuestionButton").disabled = true;

        const roomRef = ref(db, `rooms/${roomCode}`);

        await runTransaction(roomRef, room => {
            if (!room || room.status !== "playing") {
                return;
            }

            const nextIndex = room.currentQuestion + 1;

            if (nextIndex >= questions.length) {
                room.status = "finished";
            } else {
                room.currentQuestion = nextIndex;
            }

            return room;
        });

    } catch (error) {
        showMessage("Gagal mengganti pertanyaan: " + error.message);
    } finally {
        $("nextQuestionButton").disabled = false;
    }
};


// ========================================
// 16. LEADERBOARD AKHIR
// ========================================

function renderResults() {
    const players = sortPlayers(
        getPlayers(currentRoom.players || {})
    );

    if (players.length === 0) {
        $("finalLeaderboard").innerHTML =
            "<p>Belum ada hasil permainan.</p>";

        return;
    }

    $("finalLeaderboard").innerHTML =
        players.map((player, index) => {
            let medal = "";

            if (index === 0) medal = "🥇";
            else if (index === 1) medal = "🥈";
            else if (index === 2) medal = "🥉";

            return `
                <div class="player-item">

                    <span>
                        ${medal} ${index + 1}.
                        ${player.chicken}
                        ${escapeHTML(player.name)}
                    </span>

                    <strong>
                        ${player.score || 0}/${questions.length}
                    </strong>

                </div>
            `;
        }).join("");
}


// ========================================
// 17. KEMBALI KE BERANDA
// ========================================

$("backHomeButton").onclick = () => {
    if (stopRoomListener) {
        stopRoomListener();
        stopRoomListener = null;
    }

    currentRoom = null;
    roomCode = "";
    currentRole = "";

    $("hostRoomInfo").classList.add("hidden");

    showScreen("homeScreen");
};


// ========================================
// 18. INISIALISASI APLIKASI
// ========================================

try {
    await authReady;

    showScreen("homeScreen");

    console.log("Balap Ayam Multiplayer siap digunakan!");

} catch (error) {
    showMessage(
        "Gagal terhubung ke Firebase. Periksa konfigurasi dan koneksi internet."
    );

    console.error(error);
}
