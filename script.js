// DOM Elements
const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const flipBtn = document.getElementById('flipBtn');
const snapBtn = document.getElementById('snapBtn');
const aiToggle = document.getElementById('aiToggle');
const fpsDisplay = document.getElementById('fpsDisplay');
const objectCountDisplay = document.getElementById('objectCount');
const modelStatus = document.getElementById('modelStatus');
const clockDisplay = document.getElementById('clock');
const loadingOverlay = document.getElementById('loadingOverlay');

// State Variables
let model = null;
let isVideoPlaying = false;
let currentStream = null;
let facingMode = 'environment'; // Mặc định camera sau
let animationId = null;
let lastFrameTime = performance.now();
let frameCount = 0;
let isDetecting = false; 

// 1. Đồng hồ thời gian thực
setInterval(() => {
    const now = new Date();
    clockDisplay.innerText = now.toLocaleTimeString('en-US', { hour12: false });
}, 1000);

// 2. Tải mô hình AI (COCO-SSD)
async function loadModel() {
    try {
        model = await cocoSsd.load();
        modelStatus.innerText = "Ready";
        modelStatus.classList.replace('text-blue', 'text-green');
        aiToggle.disabled = false;
    } catch (error) {
        console.error("Lỗi tải Model:", error);
        modelStatus.innerText = "Error";
        modelStatus.classList.replace('text-blue', 'text-red');
    }
}
loadModel();

// 3. Khởi động Camera (Đã tối ưu cho iOS/Android)
async function startCamera() {
    loadingOverlay.style.display = 'flex';
    if (currentStream) {
        currentStream.getTracks().forEach(track => track.stop());
    }

    const constraints = {
        video: { facingMode: facingMode, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
    };

    try {
        currentStream = await navigator.mediaDevices.getUserMedia(constraints);
        video.srcObject = currentStream;
        
        // Bắt buộc gọi play() để vượt qua bảo mật của Safari/iPhone
        await video.play(); 

        // Chờ đến khi video thực sự có frame ảnh đầu tiên
        video.onloadeddata = () => {
            isVideoPlaying = true;
            loadingOverlay.style.display = 'none';
            
            // Cập nhật giao diện nút bấm
            startBtn.classList.add('hidden');
            stopBtn.classList.remove('hidden');
            flipBtn.disabled = false;
            snapBtn.disabled = false;
            
            // Bắt đầu vòng lặp vẽ khung
            detectLoop();
        };
    } catch (err) {
        loadingOverlay.style.display = 'none';
        alert("Lỗi Camera! Vui lòng cấp quyền hoặc đảm bảo link có HTTPS.");
        console.error(err);
    }
}

// Hàm tắt Camera
function stopCamera() {
    isVideoPlaying = false;
    if (currentStream) {
        currentStream.getTracks().forEach(track => track.stop());
    }
    video.srcObject = null;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    startBtn.classList.remove('hidden');
    stopBtn.classList.add('hidden');
    flipBtn.disabled = true;
    snapBtn.disabled = true;
    fpsDisplay.innerText = "0";
    objectCountDisplay.innerText = "0";
    if (animationId) cancelAnimationFrame(animationId);
}

// 4. Vòng lặp AI xử lý và vẽ khung (Đã fix lỗi Canvas bị lệch tọa độ)
async function detectLoop() {
    if (!isVideoPlaying) return;

    // Đảm bảo luồng video đã sẵn sàng trước khi ném vào AI
    if (video.readyState === 4) {
        
        // Khớp tuyệt đối kích thước Canvas với độ phân giải Video hiện tại
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
        }

        // Tính toán FPS (Khung hình/giây)
        const now = performance.now();
        frameCount++;
        if (now - lastFrameTime >= 1000) {
            fpsDisplay.innerText = frameCount;
            frameCount = 0;
            lastFrameTime = now;
        }

        if (aiToggle.checked && model && !isDetecting) {
            isDetecting = true; 
            try {
                const predictions = await model.detect(video);
                drawPredictions(predictions);
            } catch (err) {
                console.error("Lỗi AI Detect:", err);
            }
            isDetecting = false; 
        } else if (!aiToggle.checked) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            objectCountDisplay.innerText = "0";
        }
    }

    // Đệ quy vòng lặp cho khung hình tiếp theo
    animationId = requestAnimationFrame(detectLoop);
}

// 5. Hàm vẽ Bounding Box lên màn hình
function drawPredictions(predictions) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    objectCountDisplay.innerText = predictions.length;

    predictions.forEach(prediction => {
        const [x, y, width, height] = prediction.bbox;
        const text = `${prediction.class} ${(prediction.score * 100).toFixed(1)}%`;

        // Style cho khung và chữ
        ctx.strokeStyle = '#22c55e'; // Xanh lá neon
        ctx.lineWidth = 3;
        ctx.fillStyle = '#22c55e';
        ctx.font = '16px "Segoe UI", sans-serif';

        // Vẽ Khung
        ctx.strokeRect(x, y, width, height);

        // Vẽ nền cho chữ dễ đọc
        const textWidth = ctx.measureText(text).width;
        ctx.fillRect(x, y - 24, textWidth + 10, 24);

        // Ghi Text lên trên
        ctx.fillStyle = '#0f172a'; // Chữ tối trên nền xanh
        ctx.fillText(text, x + 5, y - 6);
    });
}

// 6. Gán sự kiện cho các nút bấm
startBtn.addEventListener('click', startCamera);
stopBtn.addEventListener('click', stopCamera);

// Nút lật Camera trước/sau
flipBtn.addEventListener('click', () => {
    facingMode = facingMode === 'environment' ? 'user' : 'environment';
    startCamera(); 
});

// Nút chụp ảnh màn hình
snapBtn.addEventListener('click', () => {
    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = canvas.width;
    snapCanvas.height = canvas.height;
    const snapCtx = snapCanvas.getContext('2d');
    
    // Ghép video và khung xanh vào chung một bức ảnh
    snapCtx.drawImage(video, 0, 0, snapCanvas.width, snapCanvas.height);
    snapCtx.drawImage(canvas, 0, 0);

    // Tải xuống
    const link = document.createElement('a');
    link.download = `snapshot_${new Date().getTime()}.png`;
    link.href = snapCanvas.toDataURL('image/png');
    link.click();
});