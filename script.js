// 3D BOOK MOCKUP GENERATOR V2.1
// Full-Wrap Cover Integration — aspect-ratio-safe spine textures

const holder = document.getElementById("canvas-holder");

const coverUpload = document.getElementById("coverUpload");
const fullWrapUpload = document.getElementById("fullWrapUpload");

const bgSelect = document.getElementById("bgSelect");
const spinSelect = document.getElementById("spinSelect");

const depthRange = document.getElementById("depthRange");
const tiltRange = document.getElementById("tiltRange");

const spineWidthRange = document.getElementById("spineWidthRange");
const spineWidthValue = document.getElementById("spineWidthValue");

const exportBtn = document.getElementById("exportBtn");
const stageWrap = document.getElementById("stageWrap");

const bookTitleInput = document.getElementById("bookTitle");
const authorInput = document.getElementById("authorName");

// --------------------------------------------------
// SCENE
// --------------------------------------------------

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
    45,
    holder.clientWidth / holder.clientHeight,
    0.1,
    1000
);

camera.position.z = 6;

const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true
});

renderer.setSize(holder.clientWidth, holder.clientHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
holder.appendChild(renderer.domElement);

// --------------------------------------------------
// LIGHTING
// --------------------------------------------------

scene.add(new THREE.AmbientLight(0xffffff, 1.5));

const light = new THREE.DirectionalLight(0xffffff, 1.5);
light.position.set(5, 6, 8);
scene.add(light);

// --------------------------------------------------
// BOOK VARIABLES
// --------------------------------------------------

let book;
let coverTexture;
let backTexture;
let spineTexture;
let fullWrapImage = null;

let originalRotationY = -0.6;

// Track textures created by this application so replaced
// textures can be disposed of without leaking GPU memory.
const ownedTextures = new Set();

function configureTexture(texture) {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    texture.needsUpdate = true;
    ownedTextures.add(texture);
    return texture;
}

function disposeTexture(texture) {
    if (texture && ownedTextures.has(texture)) {
        texture.dispose();
        ownedTextures.delete(texture);
    }
}

function replaceTexture(currentTexture, newTexture) {
    if (currentTexture && currentTexture !== newTexture) {
        disposeTexture(currentTexture);
    }
    return newTexture;
}

// --------------------------------------------------
// DEFAULT FRONT COVER
// --------------------------------------------------

function makeFrontTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 1000;
    canvas.height = 1600;

    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#b4572c";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 80px Arial";
    ctx.fillText(
        bookTitleInput.value || "Your Book Title",
        70,
        1180
    );

    ctx.font = "50px Arial";
    ctx.fillText(
        authorInput.value || "Author Name",
        70,
        1280
    );

    return configureTexture(new THREE.CanvasTexture(canvas));
}

// --------------------------------------------------
// ASPECT-RATIO-SAFE SECTION TEXTURE
// --------------------------------------------------

/*
 * Extracts a section of the uploaded full-wrap image and
 * places it on a canvas matching the target 3D face ratio.
 *
 * IMPORTANT:
 * The source artwork is always drawn proportionally.
 * It is never stretched to fill the canvas.
 *
 * For a spine wider than the original artwork ratio, the
 * unused side area is filled with a sampled spine background
 * colour. This preserves the logo and lettering proportions.
 */
function createSectionTexture(
    image,
    start,
    width,
    targetAspectRatio,
    options = {}
) {
    const canvasHeight = 1800;
    const safeAspect = Math.max(0.01, targetAspectRatio);
    const canvasWidth = Math.max(1, Math.round(canvasHeight * safeAspect));

    const canvas = document.createElement("canvas");
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;

    const ctx = canvas.getContext("2d");

    const sourceX = Math.max(0, Math.round(image.width * start));
    const sourceWidth = Math.max(
        1,
        Math.min(
            image.width - sourceX,
            Math.round(image.width * width)
        )
    );

    // Sample a background colour from the centre-top of the
    // selected section. This is particularly useful for the spine.
    let background = options.background || "#071827";

    try {
        const sampleX = Math.min(
            image.width - 1,
            Math.max(0, sourceX + Math.floor(sourceWidth / 2))
        );
        const sampleCanvas = document.createElement("canvas");
        sampleCanvas.width = 1;
        sampleCanvas.height = 1;
        const sampleCtx = sampleCanvas.getContext("2d", {
            willReadFrequently: true
        });
        sampleCtx.drawImage(
            image,
            sampleX, 2, 1, 1,
            0, 0, 1, 1
        );
        const pixel = sampleCtx.getImageData(0, 0, 1, 1).data;
        background = `rgb(${pixel[0]}, ${pixel[1]}, ${pixel[2]})`;
    } catch (error) {
        // Keep the fallback colour if pixel sampling is unavailable.
    }

    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Calculate the source aspect ratio and contain the artwork
    // inside the target canvas without changing its proportions.
    const sourceAspect = sourceWidth / image.height;

    let drawWidth;
    let drawHeight;

    if (sourceAspect > safeAspect) {
        drawWidth = canvas.width;
        drawHeight = drawWidth / sourceAspect;
    } else {
        drawHeight = canvas.height;
        drawWidth = drawHeight * sourceAspect;
    }

    const dx = (canvas.width - drawWidth) / 2;
    const dy = (canvas.height - drawHeight) / 2;

    ctx.drawImage(
        image,
        sourceX,
        0,
        sourceWidth,
        image.height,
        dx,
        dy,
        drawWidth,
        drawHeight
    );

    return configureTexture(new THREE.CanvasTexture(canvas));
}

// --------------------------------------------------
// FULL-WRAP COVER SEGMENTATION
// --------------------------------------------------

/*
 * The uploaded full-wrap image is divided into:
 * back cover | spine | front cover.
 *
 * The source layout is kept proportional when the spine
 * slider is adjusted. For the supplied Volume 3 artwork,
 * the observed layout is approximately:
 * back 600 px | spine 83 px | front 584 px.
 *
 * The original back/front balance is retained while the
 * selected spine percentage is adjusted.
 */
function processFullWrap(image) {
    if (!image || !image.width || !image.height) return;

    const spinePercent = THREE.MathUtils.clamp(
        parseFloat(spineWidthRange.value) / 100,
        0.03,
        0.15
    );

    const depth = parseFloat(depthRange.value);

    // Relative proportions measured from the supplied Volume 3
    // full-wrap artwork. These ratios are independent of resolution.
    const referenceBack = 600;
    const referenceSpine = 83;
    const referenceFront = 584;
    const referenceTotal = referenceBack + referenceSpine + referenceFront;

    const backShareOfNonSpine =
        referenceBack / (referenceBack + referenceFront);

    const remainingWidth = 1 - spinePercent;
    const backWidth = remainingWidth * backShareOfNonSpine;
    const frontWidth = remainingWidth - backWidth;

    const backStart = 0;
    const spineStart = backWidth;
    const frontStart = backWidth + spinePercent;

    const coverAspect = 2.4 / 3.6;
    const spineAspect = depth / 3.6;

    const newBackTexture = createSectionTexture(
        image,
        backStart,
        backWidth,
        coverAspect
    );

    const newSpineTexture = createSectionTexture(
        image,
        spineStart,
        spinePercent,
        spineAspect,
        { background: "#071827" }
    );

    const newCoverTexture = createSectionTexture(
        image,
        frontStart,
        frontWidth,
        coverAspect
    );

    backTexture = replaceTexture(backTexture, newBackTexture);
    spineTexture = replaceTexture(spineTexture, newSpineTexture);
    coverTexture = replaceTexture(coverTexture, newCoverTexture);

    spineWidthValue.textContent =
        `${parseFloat(spineWidthRange.value).toFixed(1).replace(/\.0$/, "")}%`;

    createBook(depth);
}

// --------------------------------------------------
// BUILD BOOK
// --------------------------------------------------

function createBook(depth = 0.55) {
    let previousRotationX = 0;
    let previousRotationY = originalRotationY;

    if (book) {
        previousRotationX = book.rotation.x;
        previousRotationY = book.rotation.y;

        scene.remove(book);

        if (book.geometry) {
            book.geometry.dispose();
        }

        if (Array.isArray(book.material)) {
            book.material.forEach(material => material.dispose());
        } else if (book.material) {
            book.material.dispose();
        }
    }

    const geometry = new THREE.BoxGeometry(2.4, 3.6, depth);

    const materials = [
        // RIGHT SIDE
        new THREE.MeshStandardMaterial({
            color: 0x9d4722
        }),

        // LEFT SIDE / SPINE
        new THREE.MeshStandardMaterial({
            map: spineTexture || null,
            color: spineTexture ? 0xffffff : 0x1e2438
        }),

        // TOP
        new THREE.MeshStandardMaterial({
            color: 0xf4eee5
        }),

        // BOTTOM
        new THREE.MeshStandardMaterial({
            color: 0xf4eee5
        }),

        // FRONT COVER
        new THREE.MeshStandardMaterial({
            map: coverTexture,
            color: 0xffffff
        }),

        // BACK COVER
        new THREE.MeshStandardMaterial({
            map: backTexture || null,
            color: backTexture ? 0xffffff : 0x7c3518
        })
    ];

    book = new THREE.Mesh(geometry, materials);
    book.rotation.x = previousRotationX;
    book.rotation.y = previousRotationY;

    originalRotationY = previousRotationY;
    scene.add(book);
}

// --------------------------------------------------
// INITIAL BOOK
// --------------------------------------------------

coverTexture = makeFrontTexture();
createBook();

// --------------------------------------------------
// FRONT COVER UPLOAD
// --------------------------------------------------

coverUpload.addEventListener("change", function () {
    const file = this.files[0];
    if (!file) return;

    fullWrapUpload.value = "";
    fullWrapImage = null;

    disposeTexture(backTexture);
    disposeTexture(spineTexture);
    backTexture = null;
    spineTexture = null;

    const reader = new FileReader();

    reader.onload = function (event) {
        const loader = new THREE.TextureLoader();

        loader.load(event.target.result, function (texture) {
            coverTexture = replaceTexture(
                coverTexture,
                configureTexture(texture)
            );

            createBook(parseFloat(depthRange.value));
        });
    };

    reader.readAsDataURL(file);
});

// --------------------------------------------------
// FULL-WRAP COVER UPLOAD
// --------------------------------------------------

fullWrapUpload.addEventListener("change", function () {
    const file = this.files[0];
    if (!file) return;

    coverUpload.value = "";

    const reader = new FileReader();

    reader.onload = function (event) {
        const image = new Image();

        image.onload = function () {
            fullWrapImage = image;

            // The supplied Volume 3 artwork has a measured spine
            // width of approximately 6.55% of the complete wrap.
            // Use 6.5% as the initial value when the untouched
            // HTML default is still 6%.
            if (parseFloat(spineWidthRange.value) === 6) {
                spineWidthRange.value = "6.5";
            }

            spineWidthValue.textContent =
                `${parseFloat(spineWidthRange.value)}%`;

            processFullWrap(image);
        };

        image.onerror = function () {
            alert("Unable to load the full-wrap cover image.");
        };

        image.src = event.target.result;
    };

    reader.readAsDataURL(file);
});

// --------------------------------------------------
// LIVE TITLE / AUTHOR
// --------------------------------------------------

function refreshBook() {
    if (fullWrapImage) return;

    if (!coverUpload.files[0]) {
        const newTexture = makeFrontTexture();
        coverTexture = replaceTexture(coverTexture, newTexture);
    }

    createBook(parseFloat(depthRange.value));
}

bookTitleInput.addEventListener("input", refreshBook);
authorInput.addEventListener("input", refreshBook);

// --------------------------------------------------
// SPINE WIDTH CONTROL
// --------------------------------------------------

spineWidthRange.addEventListener("input", function () {
    spineWidthValue.textContent =
        `${parseFloat(this.value).toFixed(1).replace(/\.0$/, "")}%`;

    if (fullWrapImage) {
        processFullWrap(fullWrapImage);
    }
});

// --------------------------------------------------
// BACKGROUND CONTROL
// --------------------------------------------------

bgSelect.addEventListener("change", function () {
    stageWrap.classList.remove("dark", "blue");

    if (this.value === "dark") {
        stageWrap.classList.add("dark");
    }

    if (this.value === "blue") {
        stageWrap.classList.add("blue");
    }
});

// --------------------------------------------------
// DEPTH CONTROL
// --------------------------------------------------

depthRange.addEventListener("input", function () {
    const depth = parseFloat(this.value);

    // Rebuild the spine texture using the new physical face ratio
    // before rebuilding the book geometry. This keeps the artwork
    // proportional as the depth changes.
    if (fullWrapImage) {
        processFullWrap(fullWrapImage);
    } else {
        createBook(depth);
    }
});

// --------------------------------------------------
// TILT CONTROL
// --------------------------------------------------

tiltRange.addEventListener("input", function () {
    if (book) {
        book.rotation.x = parseFloat(this.value) * 0.02;
    }
});

// --------------------------------------------------
// DRAG ROTATION
// --------------------------------------------------

let dragging = false;
let previousX = 0;
let previousY = 0;

renderer.domElement.addEventListener("pointerdown", function (event) {
    dragging = true;
    previousX = event.clientX;
    previousY = event.clientY;

    renderer.domElement.setPointerCapture(event.pointerId);
});

renderer.domElement.addEventListener("pointerup", function () {
    dragging = false;
});

renderer.domElement.addEventListener("pointercancel", function () {
    dragging = false;
});

renderer.domElement.addEventListener("pointermove", function (event) {
    if (!dragging || !book) return;

    const dx = event.clientX - previousX;
    const dy = event.clientY - previousY;

    previousX = event.clientX;
    previousY = event.clientY;

    book.rotation.y += dx * 0.01;
    book.rotation.x += dy * 0.01;

    book.rotation.x = THREE.MathUtils.clamp(
        book.rotation.x,
        -0.7,
        0.7
    );
});

// --------------------------------------------------
// ZOOM CONTROL
// --------------------------------------------------

renderer.domElement.addEventListener("wheel", function (event) {
    event.preventDefault();

    camera.position.z += event.deltaY * 0.003;

    camera.position.z = THREE.MathUtils.clamp(
        camera.position.z,
        3,
        10
    );
}, { passive: false });

// --------------------------------------------------
// EXPORT PNG
// --------------------------------------------------

exportBtn.addEventListener("click", function () {
    renderer.render(scene, camera);

    const link = document.createElement("a");
    link.download = "3d-book-mockup.png";
    link.href = renderer.domElement.toDataURL("image/png");
    link.click();
});

// --------------------------------------------------
// RESPONSIVE RESIZE
// --------------------------------------------------

window.addEventListener("resize", function () {
    const width = holder.clientWidth;
    const height = holder.clientHeight;

    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    renderer.setSize(width, height);
});

// --------------------------------------------------
// ANIMATION
// --------------------------------------------------

function animate() {
    requestAnimationFrame(animate);

    if (spinSelect.value === "on" && book) {
        book.rotation.y += 0.01;
    }

    renderer.render(scene, camera);
}

animate();
