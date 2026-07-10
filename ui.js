/**
 * Snake Duel - UI Orchestration & Event Binding
 */

class UIManager {
    constructor() {
        this.canvas = null;
        this.ctx = null;
        
        // Cache DOM elements
        this.screens = {};
        this.btnCreate = null;
        this.btnJoin = null;
        this.txtRoomCodeInput = null;
        this.lblWaitingRoomCode = null;
        this.lblTimer = null;
        this.lblScoreP1 = null;
        this.lblScoreP2 = null;
        
        // Overlay and Toast
        this.countdownOverlay = null;
        this.countdownText = null;
        this.resultsOverlay = null;
        this.toast = null;
        
        // Replay/Leave buttons
        this.btnPlayAgain = null;
        this.btnLeaveGame = null;
        this.lblReplayStatus = null;
    }

    init() {
        // Core elements
        this.canvas = document.getElementById('game-canvas');
        this.ctx = this.canvas.getContext('2d');
        
        // Set canvas internal logical resolution
        this.canvas.width = 700;
        this.canvas.height = 700;

        // Screens mapping
        this.screens = {
            lobby: document.getElementById('lobby-screen'),
            waiting: document.getElementById('waiting-screen'),
            game: document.getElementById('game-screen'),
            results: document.getElementById('results-screen')
        };

        // Lobby Controls
        this.btnCreate = document.getElementById('btn-create');
        this.btnJoin = document.getElementById('btn-join');
        this.txtRoomCodeInput = document.getElementById('room-code-input');
        
        // Waiting Screen Code display
        this.lblWaitingRoomCode = document.getElementById('waiting-room-code');

        // Scoreboard
        this.lblTimer = document.getElementById('timer-val');
        this.lblScoreP1 = document.getElementById('score-p1-val');
        this.lblScoreP2 = document.getElementById('score-p2-val');

        // Overlays & Toast
        this.countdownOverlay = document.getElementById('countdown-overlay');
        this.countdownText = document.getElementById('countdown-text');
        this.toast = document.getElementById('toast');

        // Results screen bindings
        this.btnPlayAgain = document.getElementById('btn-play-again');
        this.btnLeaveGame = document.getElementById('btn-leave');
        this.lblReplayStatus = document.getElementById('replay-status');

        this.bindEvents();
        
        // Draw the initial grid backdrop onto canvas
        window.game.draw(this.canvas, this.ctx);
    }

    bindEvents() {
        // 1. Lobby Button: Create Room
        this.btnCreate.addEventListener('click', () => {
            window.gameAudio.playClick();
            this.setButtonLoading(this.btnCreate, true, 'Creating...');
            this.btnJoin.disabled = true;

            window.network.createRoom(
                (code) => {
                    this.setButtonLoading(this.btnCreate, false, 'Create Room');
                    this.btnJoin.disabled = false;
                    this.transitionToWaiting(code);
                },
                (err) => {
                    this.setButtonLoading(this.btnCreate, false, 'Create Room');
                    this.btnJoin.disabled = false;
                    this.showToast(err);
                }
            );
        });

        // 2. Lobby Button: Join Room
        this.btnJoin.addEventListener('click', () => {
            const enteredCode = this.txtRoomCodeInput.value.toUpperCase().trim();
            if (!enteredCode) {
                this.showToast('Please enter a room code.');
                return;
            }

            window.gameAudio.playClick();
            this.setButtonLoading(this.btnJoin, true, 'Joining...');
            this.btnCreate.disabled = true;

            window.network.joinRoom(
                enteredCode,
                () => {
                    // Success is handled by connection open event
                },
                (err) => {
                    this.setButtonLoading(this.btnJoin, false, 'Join Room');
                    this.btnCreate.disabled = false;
                    this.showToast(err);
                }
            );
        });

        // 3. Results Button: Play Again
        this.btnPlayAgain.addEventListener('click', () => {
            window.gameAudio.playClick();
            this.btnPlayAgain.disabled = true;
            this.btnPlayAgain.textContent = 'Ready!';
            window.network.requestReplay();
        });

        // 4. Results Button: Leave Room
        this.btnLeaveGame.addEventListener('click', () => {
            window.gameAudio.playClick();
            window.network.leaveRoom();
        });

        // 5. Desktop keyboard controls
        window.addEventListener('keydown', (e) => {
            if (!window.game.gameActive) return;

            let dir = null;
            switch (e.key.toLowerCase()) {
                case 'w':
                case 'arrowup':
                    dir = { x: 0, y: -1 };
                    e.preventDefault(); // Stop window from scrolling
                    break;
                case 's':
                case 'arrowdown':
                    dir = { x: 0, y: 1 };
                    e.preventDefault();
                    break;
                case 'a':
                case 'arrowleft':
                    dir = { x: -1, y: 0 };
                    e.preventDefault();
                    break;
                case 'd':
                case 'arrowright':
                    dir = { x: 1, y: 0 };
                    e.preventDefault();
                    break;
            }

            if (dir) {
                window.network.sendDirection(dir);
            }
        });

        // 6. Mobile on-screen D-Pad buttons
        const bindGamepadBtn = (elemId, dir) => {
            const btn = document.getElementById(elemId);
            if (!btn) return;
            
            const handleInput = (e) => {
                e.preventDefault();
                if (!window.game.gameActive) return;
                window.network.sendDirection(dir);
            };

            btn.addEventListener('touchstart', handleInput, { passive: false });
            btn.addEventListener('mousedown', handleInput);
        };

        bindGamepadBtn('btn-up', { x: 0, y: -1 });
        bindGamepadBtn('btn-down', { x: 0, y: 1 });
        bindGamepadBtn('btn-left', { x: -1, y: 0 });
        bindGamepadBtn('btn-right', { x: 1, y: 0 });
    }

    setButtonLoading(btn, isLoading, defaultText) {
        if (isLoading) {
            btn.disabled = true;
            btn.textContent = defaultText;
        } else {
            btn.disabled = false;
            btn.textContent = defaultText;
        }
    }

    // Navigation transitions
    showScreen(screenName) {
        Object.keys(this.screens).forEach(key => {
            this.screens[key].classList.remove('active');
        });
        if (this.screens[screenName]) {
            this.screens[screenName].classList.add('active');
        }
    }

    transitionToLobby() {
        this.setButtonLoading(this.btnJoin, false, 'Join Room');
        this.setButtonLoading(this.btnCreate, false, 'Create Room');
        this.btnJoin.disabled = false;
        this.btnCreate.disabled = false;
        this.txtRoomCodeInput.value = '';
        this.showScreen('lobby');
    }

    transitionToWaiting(code) {
        this.lblWaitingRoomCode.textContent = code;
        this.showScreen('waiting');
    }

    transitionToWaitingForCountdown() {
        this.resetGameUI();
        this.showScreen('game');
    }

    resetGameUI() {
        this.countdownOverlay.style.display = 'none';
        this.lblTimer.textContent = '01:00';
        this.lblTimer.classList.remove('warning');
        this.lblScoreP1.textContent = '0';
        this.lblScoreP2.textContent = '0';
        
        // Reset Results Panel Buttons
        this.btnPlayAgain.disabled = false;
        this.btnPlayAgain.textContent = 'Play Again';
        this.lblReplayStatus.textContent = '';
        this.showScreen('game');

        // Draw initial board
        window.game.draw(this.canvas, this.ctx);
    }

    // Refresh canvas and text panels
    updateScoresAndTimer() {
        this.lblScoreP1.textContent = window.game.p1.score;
        this.lblScoreP2.textContent = window.game.p2.score;

        // Convert seconds to MM:SS format
        const m = Math.floor(window.game.timer / 60);
        const s = window.game.timer % 60;
        const formattedTime = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        
        this.lblTimer.textContent = formattedTime;

        // Add warning visual pulse in last 5 seconds
        if (window.game.timer <= 5) {
            this.lblTimer.classList.add('warning');
        } else {
            this.lblTimer.classList.remove('warning');
        }
    }

    // Render countdown animations
    triggerCountdownOverlay(duration, onComplete) {
        this.countdownOverlay.style.display = 'flex';
        let currentNum = duration;

        const tick = () => {
            if (currentNum > 0) {
                this.countdownText.textContent = currentNum;
                if (typeof window.gameAudio !== 'undefined') {
                    window.gameAudio.playTick();
                }
                
                // Trigger CSS scale pop animation
                this.countdownText.classList.remove('countdown-anim');
                void this.countdownText.offsetWidth; // Trigger reflow to restart animation
                this.countdownText.classList.add('countdown-anim');

                currentNum--;
                setTimeout(tick, 1000);
            } else {
                // Display 'GO!'
                this.countdownText.textContent = 'GO!';
                if (typeof window.gameAudio !== 'undefined') {
                    window.gameAudio.playTick();
                }
                
                this.countdownText.classList.remove('countdown-anim');
                void this.countdownText.offsetWidth;
                this.countdownText.classList.add('countdown-anim');

                setTimeout(() => {
                    this.countdownOverlay.style.display = 'none';
                    onComplete();
                }, 800);
            }
        };

        tick();
    }

    // End Game Screen Display
    showResults(p1Score, p2Score) {
        const title = document.getElementById('results-title');
        const p1ScoreDisplay = document.getElementById('results-p1-score');
        const p2ScoreDisplay = document.getElementById('results-p2-score');

        p1ScoreDisplay.textContent = p1Score;
        p2ScoreDisplay.textContent = p2Score;

        if (p1Score > p2Score) {
            title.textContent = 'Player 1 Wins!';
            title.className = 'winner-banner p1-win';
            if (window.network.role === 'host') {
                window.gameAudio.playWin();
            } else {
                window.gameAudio.playLose(); // client lost
            }
        } else if (p2Score > p1Score) {
            title.textContent = 'Player 2 Wins!';
            title.className = 'winner-banner p2-win';
            if (window.network.role === 'client') {
                window.gameAudio.playWin();
            } else {
                window.gameAudio.playLose(); // host lost
            }
        } else {
            title.textContent = "It's a Draw!";
            title.className = 'winner-banner draw';
            window.gameAudio.playLose(); // minor chords for draw
        }

        this.showScreen('results');
    }

    updateReplayStatus(statusText) {
        this.lblReplayStatus.textContent = statusText;
    }

    // Display temporary message toast
    showToast(message) {
        this.toast.textContent = message;
        this.toast.classList.add('show');
        
        setTimeout(() => {
            this.toast.classList.remove('show');
        }, 3000);
    }
}

// Initialize on DOM ready
window.ui = new UIManager();
document.addEventListener('DOMContentLoaded', () => {
    window.ui.init();
});
