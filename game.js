/**
 * Snake Duel - Game Logic and Canvas Rendering
 */

const GRID_SIZE = 20; // 20px per cell
const CANVAS_SIZE = 700; // 700px total width/height
const GRID_COLS = CANVAS_SIZE / GRID_SIZE; // 35 cells
const GRID_ROWS = CANVAS_SIZE / GRID_SIZE; // 35 cells

class Particle {
    constructor(x, y, color) {
        // x, y in grid coordinates. Translate to canvas coordinates.
        this.x = (x + 0.5) * GRID_SIZE;
        this.y = (y + 0.5) * GRID_SIZE;
        this.vx = (Math.random() - 0.5) * 8;
        this.vy = (Math.random() - 0.5) * 8;
        this.radius = Math.random() * 4 + 2;
        this.alpha = 1;
        this.decay = Math.random() * 0.05 + 0.02;
        this.color = color;
    }

    update() {
        this.x += this.vx;
        this.y += this.vy;
        this.alpha -= this.decay;
    }

    draw(ctx) {
        ctx.save();
        ctx.globalAlpha = this.alpha;
        ctx.shadowBlur = 10;
        ctx.shadowColor = this.color;
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

class SnakeGame {
    constructor() {
        this.reset();
    }

    reset() {
        // Player 1 - Neon Green
        this.p1 = {
            body: [
                { x: 5, y: 17 },
                { x: 4, y: 17 },
                { x: 3, y: 17 }
            ],
            dir: { x: 1, y: 0 }, // start moving right
            score: 0,
            color: '#00ff66',
            colorGlow: 'rgba(0, 255, 102, 0.5)'
        };

        // Player 2 - Neon Cyan
        this.p2 = {
            body: [
                { x: 29, y: 17 },
                { x: 30, y: 17 },
                { x: 31, y: 17 }
            ],
            dir: { x: -1, y: 0 }, // start moving left
            score: 0,
            color: '#00f0ff',
            colorGlow: 'rgba(0, 240, 255, 0.5)'
        };

        this.food = { x: 17, y: 10 };
        this.timer = 60; // seconds
        this.particles = [];
        this.gameActive = false;
        
        // Spawn first food in a good place
        this.spawnFood();
    }

    // Set directions for players (Host authority writes these)
    setDirections(p1Dir, p2Dir) {
        if (p1Dir) this.p1.dir = this.validateDirection(this.p1.dir, p1Dir);
        if (p2Dir) this.p2.dir = this.validateDirection(this.p2.dir, p2Dir);
    }

    // Ensure snake cannot reverse into itself
    validateDirection(current, next) {
        if (current.x !== 0 && next.x !== 0) return current; // horizontal lock
        if (current.y !== 0 && next.y !== 0) return current; // vertical lock
        return next;
    }

    spawnFood() {
        let attempts = 0;
        let newFood;
        const occupied = [...this.p1.body, ...this.p2.body];

        do {
            newFood = {
                x: Math.floor(Math.random() * GRID_COLS),
                y: Math.floor(Math.random() * GRID_ROWS)
            };
            attempts++;
        } while (occupied.some(cell => cell.x === newFood.x && cell.y === newFood.y) && attempts < 100);

        this.food = newFood;
    }

    // Host checks collisions and moves snakes forward by one unit
    tickPhysics() {
        if (!this.gameActive) return;

        // Move Player 1
        const head1 = {
            x: (this.p1.body[0].x + this.p1.dir.x + GRID_COLS) % GRID_COLS,
            y: (this.p1.body[0].y + this.p1.dir.y + GRID_ROWS) % GRID_ROWS
        };
        this.p1.body.unshift(head1);

        const p1Eats = (head1.x === this.food.x && head1.y === this.food.y);
        if (p1Eats) {
            this.p1.score++;
            this.triggerEatVisuals(this.food.x, this.food.y, this.p1.color);
        } else {
            this.p1.body.pop();
        }

        // Move Player 2
        const head2 = {
            x: (this.p2.body[0].x + this.p2.dir.x + GRID_COLS) % GRID_COLS,
            y: (this.p2.body[0].y + this.p2.dir.y + GRID_ROWS) % GRID_ROWS
        };
        this.p2.body.unshift(head2);

        const p2Eats = (head2.x === this.food.x && head2.y === this.food.y);
        if (p2Eats) {
            this.p2.score++;
            this.triggerEatVisuals(this.food.x, this.food.y, this.p2.color);
        } else {
            this.p2.body.pop();
        }

        // Handle food respawn if eaten
        if (p1Eats || p2Eats) {
            this.spawnFood();
            // Audio triggered locally on host. Client will trigger via its own state change detector
            if (typeof window.gameAudio !== 'undefined') {
                window.gameAudio.playEat();
            }
        }

        // Update particles
        this.particles.forEach(p => p.update());
        this.particles = this.particles.filter(p => p.alpha > 0);
    }

    triggerEatVisuals(x, y, color) {
        for (let i = 0; i < 15; i++) {
            this.particles.push(new Particle(x, y, color));
        }
    }

    // Capture simplified state JSON to transmit over WebRTC
    serializeState() {
        return {
            p1: {
                body: this.p1.body,
                score: this.p1.score
            },
            p2: {
                body: this.p2.body,
                score: this.p2.score
            },
            food: this.food,
            timer: this.timer
        };
    }

    // Apply received state from Host to local Client variables
    deserializeState(state) {
        // Detect if food has changed or score has increased to trigger client audio/particles
        const p1ScoreIncreased = state.p1.score > this.p1.score;
        const p2ScoreIncreased = state.p2.score > this.p2.score;
        
        if (p1ScoreIncreased || p2ScoreIncreased) {
            const scorerColor = p1ScoreIncreased ? this.p1.color : this.p2.color;
            this.triggerEatVisuals(state.food.x, state.food.y, scorerColor);
            if (typeof window.gameAudio !== 'undefined') {
                window.gameAudio.playEat();
            }
        }

        this.p1.body = state.p1.body;
        this.p1.score = state.p1.score;
        this.p2.body = state.p2.body;
        this.p2.score = state.p2.score;
        this.food = state.food;
        this.timer = state.timer;
    }

    // Frame Draw Function
    draw(canvas, ctx) {
        // 1. Clear with deep space color
        ctx.fillStyle = '#0a0915';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // 2. Draw Faint Space Grid
        ctx.strokeStyle = 'rgba(123, 44, 191, 0.04)';
        ctx.lineWidth = 1;
        for (let x = 0; x < canvas.width; x += GRID_SIZE) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, canvas.height);
            ctx.stroke();
        }
        for (let y = 0; y < canvas.height; y += GRID_SIZE) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(canvas.width, y);
            ctx.stroke();
        }

        // 3. Draw Snakes
        this.drawSnake(ctx, this.p1.body, this.p1.color, this.p1.colorGlow);
        this.drawSnake(ctx, this.p2.body, this.p2.color, this.p2.colorGlow);

        // 4. Draw Food (Pulsing glowing circle)
        const pulse = Math.sin(Date.now() / 150) * 2;
        const radius = (GRID_SIZE / 2 - 2) + pulse;

        ctx.save();
        ctx.shadowBlur = 18;
        ctx.shadowColor = '#ff007f';
        ctx.fillStyle = '#ff007f';
        ctx.beginPath();
        ctx.arc(
            (this.food.x + 0.5) * GRID_SIZE,
            (this.food.y + 0.5) * GRID_SIZE,
            Math.max(4, radius),
            0,
            Math.PI * 2
        );
        ctx.fill();
        ctx.restore();

        // 5. Draw Particles
        this.particles.forEach(p => p.draw(ctx));
    }

    drawSnake(ctx, body, color, glowColor) {
        if (!body || body.length === 0) return;

        ctx.save();
        ctx.shadowBlur = 12;
        ctx.shadowColor = glowColor;
        ctx.fillStyle = color;

        body.forEach((cell, index) => {
            const x = cell.x * GRID_SIZE;
            const y = cell.y * GRID_SIZE;
            
            // Draw rounded capsules for the body
            let radius = GRID_SIZE / 2 - 1;
            
            if (index === 0) {
                // Head - slightly larger
                ctx.beginPath();
                ctx.arc(x + GRID_SIZE / 2, y + GRID_SIZE / 2, radius + 1, 0, 2 * Math.PI);
                ctx.fill();

                // Draw small glowing "eyes" on head depending on direction
                // For simplicity, we just draw a small core circle inside the head
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(x + GRID_SIZE / 2, y + GRID_SIZE / 2, radius / 3, 0, 2 * Math.PI);
                ctx.fill();
                ctx.fillStyle = color; // restore
            } else {
                // Body cells
                ctx.beginPath();
                ctx.roundRect(x + 1, y + 1, GRID_SIZE - 2, GRID_SIZE - 2, 6);
                ctx.fill();
            }
        });

        ctx.restore();
    }
}

// Export a single instance to be used across modules
window.game = new SnakeGame();

