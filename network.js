/**
 * Snake Duel - P2P Network Synchronization using PeerJS
 */

const PEER_OPTIONS = {
    host: '0.peerjs.com',
    port: 443,
    secure: true,
    path: '/',
    config: {
        iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun2.l.google.com:19302' }
        ]
    }
};

class NetworkManager {
    constructor() {
        this.peer = null;
        this.conn = null;
        this.role = null; // 'host' or 'client'
        this.roomCode = null;
        this.isConnected = false;
        
        // Host-specific state
        this.gameLoopInterval = null;
        this.timerInterval = null;
        
        // Replay states
        this.hostReady = false;
        this.clientReady = false;
        
        // Current local direction input to prevent spam
        this.lastSentDir = { x: 0, y: 0 };
    }

    // Generate random 4-letter uppercase code
    generateRoomCode() {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        let code = '';
        for (let i = 0; i < 4; i++) {
            code += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return code;
    }

    // Create a new room as Host
    createRoom(onSuccess, onError) {
        this.role = 'host';
        this.roomCode = this.generateRoomCode();
        const peerId = `snake-duel-${this.roomCode}`;

        // Create Peer connection on default PeerJS cloud broker
        this.peer = new Peer(peerId, PEER_OPTIONS);

        this.peer.on('open', (id) => {
            console.log('Host Peer open with ID:', id);
            this.hostReady = false;
            this.clientReady = false;
            onSuccess(this.roomCode);
        });

        this.peer.on('connection', (connection) => {
            if (this.conn) {
                // Room already has P2 connected, reject additional connections
                console.log('Rejecting connection, room full.');
                connection.on('open', () => {
                    connection.send({ type: 'ROOM_FULL' });
                    setTimeout(() => connection.close(), 500);
                });
                return;
            }

            this.conn = connection;
            this.setupConnection();
        });

        this.peer.on('error', (err) => {
            console.error('Host peer error:', err);
            if (err.type === 'unavailable-id') {
                // Collision happened (rare), retry with new code
                this.createRoom(onSuccess, onError);
            } else {
                onError(err.message || 'Failed to initialize Host connection.');
            }
        });
    }

    // Join an existing room as Client
    joinRoom(code, onSuccess, onError) {
        this.role = 'client';
        this.roomCode = code.toUpperCase().trim();
        const hostPeerId = `snake-duel-${this.roomCode}`;

        this.peer = new Peer(PEER_OPTIONS);

        this.peer.on('open', (id) => {
            console.log('Client Peer open with ID:', id);
            this.conn = this.peer.connect(hostPeerId);
            this.setupConnection();
        });

        this.peer.on('error', (err) => {
            console.error('Client peer error:', err);
            if (err.type === 'peer-unavailable') {
                onError('Room not found. Check the code and try again.');
                this.leaveRoom();
            } else {
                onError(err.message || 'Failed to connect to room.');
                this.leaveRoom();
            }
        });
    }

    // Bind WebRTC connection listeners
    setupConnection() {
        this.conn.on('open', () => {
            this.isConnected = true;
            console.log(`Connected to peer as ${this.role}`);
            
            if (this.role === 'host') {
                // Host confirms P2 joined
                this.conn.send({ type: 'JOIN_CONFIRM' });
                // Reset the game instance to prepare for a fresh start
                window.game.reset();
                window.ui.transitionToWaitingForCountdown();
                
                // Let's delay slightly to let client process transition before countdown
                setTimeout(() => {
                    this.startCountdown();
                }, 1000);
            }
        });

        this.conn.on('data', (data) => {
            this.handleMessage(data);
        });

        this.conn.on('close', () => {
            console.log('Connection closed.');
            this.handleDisconnect();
        });

        this.conn.on('error', (err) => {
            console.error('Connection error:', err);
            this.handleDisconnect();
        });
    }

    // Process incoming WebRTC packets
    handleMessage(data) {
        switch (data.type) {
            case 'ROOM_FULL':
                window.ui.showToast('Room is full!');
                this.leaveRoom();
                break;

            case 'JOIN_CONFIRM':
                console.log('Join confirmed by host!');
                window.game.reset();
                window.ui.transitionToWaitingForCountdown();
                break;

            case 'START_COUNTDOWN':
                window.ui.triggerCountdownOverlay(data.duration, () => {
                    // Start rendering client side
                    console.log('Client countdown finished. Game starting.');
                });
                break;

            case 'GAME_STATE':
                // Client receives and renders state
                if (this.role === 'client') {
                    window.game.deserializeState(data.state);
                    window.ui.updateScoresAndTimer();
                    window.game.draw(window.ui.canvas, window.ui.ctx);
                }
                break;

            case 'CLIENT_INPUT':
                // Host receives input and applies it to P2
                if (this.role === 'host') {
                    window.game.setDirections(null, data.dir);
                }
                break;

            case 'GAME_OVER':
                window.game.gameActive = false;
                this.stopGameLoop();
                window.ui.showResults(data.p1Score, data.p2Score);
                break;

            case 'REPLAY_REQUEST':
                if (this.role === 'host') {
                    this.clientReady = true;
                    window.ui.updateReplayStatus('Player 2 Ready');
                    this.checkReplayReadiness();
                } else {
                    this.hostReady = true;
                    window.ui.updateReplayStatus('Host Ready');
                }
                break;

            case 'REPLAY_READY':
                // Client reset
                this.hostReady = false;
                this.clientReady = false;
                window.game.reset();
                window.ui.resetGameUI();
                break;
        }
    }

    // Host triggers game countdown
    startCountdown() {
        if (this.role !== 'host') return;

        // Reset replay flags
        this.hostReady = false;
        this.clientReady = false;

        // Tell client to start countdown
        this.conn.send({ type: 'START_COUNTDOWN', duration: 3 });

        // Trigger countdown locally
        window.ui.triggerCountdownOverlay(3, () => {
            this.startGameLoop();
        });
    }

    // Host authoritative game physics loops
    startGameLoop() {
        if (this.role !== 'host') return;

        window.game.gameActive = true;
        
        // 1. Physics sync at 20 FPS (every 50ms)
        this.gameLoopInterval = setInterval(() => {
            window.game.tickPhysics();
            
            // Broadcast state to client
            if (this.conn && this.isConnected) {
                this.conn.send({
                    type: 'GAME_STATE',
                    state: window.game.serializeState()
                });
            }
            
            // Draw locally
            window.game.draw(window.ui.canvas, window.ui.ctx);
            window.ui.updateScoresAndTimer();
        }, 50);

        // 2. Timer Countdown every 1s
        this.timerInterval = setInterval(() => {
            if (window.game.timer > 0) {
                window.game.timer--;
                if (window.game.timer <= 5) {
                    // Tick sound on both
                    if (typeof window.gameAudio !== 'undefined') {
                        window.gameAudio.playTick();
                    }
                }
            } else {
                this.endGame();
            }
        }, 1000);
    }

    stopGameLoop() {
        if (this.gameLoopInterval) {
            clearInterval(this.gameLoopInterval);
            this.gameLoopInterval = null;
        }
        if (this.timerInterval) {
            clearInterval(this.timerInterval);
            this.timerInterval = null;
        }
    }

    // Host terminates game and sends score data
    endGame() {
        this.stopGameLoop();
        window.game.gameActive = false;

        const p1Score = window.game.p1.score;
        const p2Score = window.game.p2.score;

        // Send Game Over packet to client
        if (this.conn && this.isConnected) {
            this.conn.send({
                type: 'GAME_OVER',
                p1Score: p1Score,
                p2Score: p2Score
            });
        }

        window.ui.showResults(p1Score, p2Score);
    }

    // Send local directions
    sendDirection(dir) {
        if (!this.isConnected || !window.game.gameActive) return;

        // Prevent redundant network frames if direction hasn't changed
        if (dir.x === this.lastSentDir.x && dir.y === this.lastSentDir.y) return;
        this.lastSentDir = dir;

        if (this.role === 'host') {
            // Apply immediately to P1
            window.game.setDirections(dir, null);
        } else {
            // Send client input
            this.conn.send({
                type: 'CLIENT_INPUT',
                dir: dir
            });
        }
    }

    // Manage Replay triggers
    requestReplay() {
        if (!this.isConnected) return;

        if (this.role === 'host') {
            this.hostReady = true;
            window.ui.updateReplayStatus('Waiting for Player 2...');
            this.conn.send({ type: 'REPLAY_REQUEST' });
            this.checkReplayReadiness();
        } else {
            this.clientReady = true;
            window.ui.updateReplayStatus('Waiting for Host...');
            this.conn.send({ type: 'REPLAY_REQUEST' });
        }
    }

    // Host checks if both players ready for replay
    checkReplayReadiness() {
        if (this.role === 'host' && this.hostReady && this.clientReady) {
            // Clear current boards and broadcast
            window.game.reset();
            this.conn.send({ type: 'REPLAY_READY' });
            window.ui.resetGameUI();
            
            // Wait 500ms before triggering countdown to let DOM reset
            setTimeout(() => {
                this.startCountdown();
            }, 500);
        }
    }

    // Handles opponent disconnect
    handleDisconnect() {
        if (!this.isConnected) return;
        
        console.log('Opponent left room');
        this.stopGameLoop();
        this.isConnected = false;
        
        if (typeof window.gameAudio !== 'undefined') {
            window.gameAudio.playDisconnect();
        }
        
        window.ui.showToast('Opponent Left the Room.');
        this.leaveRoom();
    }

    // Completely tears down Peer and restores Lobby state
    leaveRoom() {
        this.stopGameLoop();
        this.isConnected = false;
        this.hostReady = false;
        this.clientReady = false;
        this.role = null;
        this.roomCode = null;
        this.lastSentDir = { x: 0, y: 0 };

        if (this.conn) {
            this.conn.close();
            this.conn = null;
        }

        if (this.peer) {
            this.peer.destroy();
            this.peer = null;
        }

        window.ui.transitionToLobby();
    }
}

// Export a single instance to be used across modules
window.network = new NetworkManager();
