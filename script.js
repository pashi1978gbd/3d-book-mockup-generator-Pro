// 3D BOOK MOCKUP GENERATOR V2.3.3
// White Right Book Edge + Back-Cover Horizontal and Vertical Alignment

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


// SCENE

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

renderer.setPixelRatio(
    Math.min(window.devicePixelRatio, 2)
);

renderer.outputColorSpace = THREE.SRGBColorSpace;

holder.appendChild(renderer.domElement);


// LIGHTING

scene.add(
    new THREE.AmbientLight(0xffffff, 1.5)
);

const light = new THREE.DirectionalLight(
    0xffffff,
    1.5
);

light.position.set(5, 6, 8);

scene.add(light);


// BOOK VARIABLES

let book;
let coverTexture;

let backTexture;
let spineTexture;

let fullWrapImage = null;

let originalRotationY = -0.6;


// TEXTURE SETTINGS

function configureTexture(texture) {

    texture.colorSpace = THREE.SRGBColorSpace;

    texture.anisotropy =
        renderer.capabilities.getMaxAnisotropy();

    texture.needsUpdate = true;

    return texture;
}


// DEFAULT FRONT COVER

function makeFrontTexture() {

    const canvas = document.createElement("canvas");

    canvas.width = 1000;
    canvas.height = 1600;

    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#b4572c";

    ctx.fillRect(0, 0, 1000, 1600);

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

    return configureTexture(
        new THREE.CanvasTexture(canvas)
    );
}


// CREATE A PROPORTION-PRESERVING TEXTURE FROM A FULL-WRAP SECTION
// The source section is contained inside the target canvas; it is never stretched.
// scale=1 keeps the complete section visible. Spine scale is controlled separately.

function createSectionTexture(image, start, width, targetAspectRatio, scale = 1, fillMargins = false, offsetX = 0, offsetY = 0) {

    const canvas = document.createElement("canvas");
    canvas.height = 1600;
    canvas.width = Math.max(
        1,
        Math.round(canvas.height * targetAspectRatio)
    );

    const ctx = canvas.getContext("2d");

    const sourceX = image.width * start;
    const sourceWidth = image.width * width;

    const sourceAspect = sourceWidth / image.height;
    const targetAspect = canvas.width / canvas.height;

    let drawWidth;
    let drawHeight;

    if (sourceAspect > targetAspect) {
        drawWidth = canvas.width;
        drawHeight = drawWidth / sourceAspect;
    } else {
        drawHeight = canvas.height;
        drawWidth = drawHeight * sourceAspect;
    }

    drawWidth *= scale;
    drawHeight *= scale;

    const drawX = (canvas.width - drawWidth) / 2;
    const drawY = (canvas.height - drawHeight) / 2;

    // Fill unused texture space with a sampled source background colour when requested.
    // The artwork itself remains proportionally scaled and is never stretched.
    if (fillMargins) {
        const sampleCanvas = document.createElement("canvas");
        sampleCanvas.width = 1;
        sampleCanvas.height = 1;

        const sampleContext = sampleCanvas.getContext("2d");
        const sampleX = offsetX < 0
            ? Math.max(0, sourceX + sourceWidth - 1)
            : sourceX + sourceWidth / 2;

        sampleContext.drawImage(
            image,
            sampleX,
            Math.min(1, image.height - 1),
            1,
            1,
            0,
            0,
            1,
            1
        );

        const sampledPixel = sampleContext.getImageData(0, 0, 1, 1).data;
        ctx.fillStyle = `rgb(${sampledPixel[0]}, ${sampledPixel[1]}, ${sampledPixel[2]})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    ctx.drawImage(
        image,
        sourceX,
        0,
        sourceWidth,
        image.height,
        drawX + offsetX,
        drawY + offsetY,
        drawWidth,
        drawHeight
    );

    return configureTexture(
        new THREE.CanvasTexture(canvas)
    );
}


// FULL-WRAP COVER SEGMENTATION
// Fixed boundaries measured from the supplied 1267 x 873 cover artwork.
// Back: x=0..568 | Spine: x=568..683 | Front: x=683..1267.
// The spine slider scales the artwork inside the spine face; it does not
// change these source boundaries or the physical book thickness.

const FULL_WRAP_REFERENCE_WIDTH = 1267;
const BACK_END_X = 568;
const SPINE_END_X = 683;
const SOURCE_SPINE_PERCENT =
    (SPINE_END_X - BACK_END_X) / FULL_WRAP_REFERENCE_WIDTH * 100;

function disposeTexture(texture) {
    if (texture) {
        texture.dispose();
    }
}

function processFullWrap(image) {

    const depth = parseFloat(depthRange.value);

    const backStart = 0;
    const backWidth = BACK_END_X / FULL_WRAP_REFERENCE_WIDTH;

    const spineStart = BACK_END_X / FULL_WRAP_REFERENCE_WIDTH;
    const spineWidth = (SPINE_END_X - BACK_END_X) / FULL_WRAP_REFERENCE_WIDTH;

    const frontStart = SPINE_END_X / FULL_WRAP_REFERENCE_WIDTH;
    const frontWidth = (FULL_WRAP_REFERENCE_WIDTH - SPINE_END_X) /
        FULL_WRAP_REFERENCE_WIDTH;

    const coverAspect = 2.4 / 3.6;
    const spineAspect = depth / 3.6;

    // Spine Width (%) changes only the artwork scale within the spine face.
    // At the source artwork's natural percentage, scale = 1.
    const selectedSpineScale =
        parseFloat(spineWidthRange.value) / SOURCE_SPINE_PERCENT;

    disposeTexture(backTexture);
    disposeTexture(spineTexture);
    disposeTexture(coverTexture);

    backTexture = createSectionTexture(
        image,
        backStart,
        backWidth,
        coverAspect,
        1,
        true,
        -Math.round(20 * 1600 / image.height),
        -Math.round(10 * 1600 / image.height)
    );

    spineTexture = createSectionTexture(
        image,
        spineStart,
        spineWidth,
        spineAspect,
        selectedSpineScale,
        true
    );

    coverTexture = createSectionTexture(
        image,
        frontStart,
        frontWidth,
        coverAspect
    );

    createBook(depth);
}


// BUILD BOOK

function createBook(depth = 0.55) {

    let previousRotationX = 0;
    let previousRotationY = originalRotationY;

    if (book) {

        previousRotationX = book.rotation.x;

        previousRotationY = book.rotation.y;

        scene.remove(book);

        book.geometry.dispose();

        book.material.forEach(material => {

            material.dispose();

        });

    }

    const geometry = new THREE.BoxGeometry(
        2.4,
        3.6,
        depth
    );


    const materials = [

        // RIGHT SIDE

        new THREE.MeshStandardMaterial({
            color: 0xf4eee5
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


    book = new THREE.Mesh(
        geometry,
        materials
    );

    book.rotation.x = previousRotationX;

    book.rotation.y = previousRotationY;

    originalRotationY = previousRotationY;

    scene.add(book);
}


// INITIAL BOOK

coverTexture = makeFrontTexture();

createBook();


// FRONT COVER UPLOAD

coverUpload.addEventListener("change", function () {

    const file = this.files[0];

    if (!file) return;

    fullWrapUpload.value = "";

    fullWrapImage = null;

    backTexture = null;

    spineTexture = null;

    const reader = new FileReader();

    reader.onload = function (event) {

        const loader = new THREE.TextureLoader();

        loader.load(event.target.result, function (texture) {

            coverTexture = configureTexture(texture);

            createBook(
                parseFloat(depthRange.value)
            );

        });

    };

    reader.readAsDataURL(file);

});


// FULL-WRAP COVER UPLOAD

fullWrapUpload.addEventListener("change", function () {

    const file = this.files[0];

    if (!file) return;

    coverUpload.value = "";

    const reader = new FileReader();

    reader.onload = function (event) {

        const image = new Image();

        image.onload = function () {

            fullWrapImage = image;

            processFullWrap(image);

        };

        image.onerror = function () {

            alert("Unable to load the full-wrap cover image.");

        };

        image.src = event.target.result;

    };

    reader.readAsDataURL(file);

});


// LIVE TITLE / AUTHOR

function refreshBook() {

    if (fullWrapImage) return;

    if (!coverUpload.files[0]) {

        coverTexture = makeFrontTexture();

    }

    createBook(
        parseFloat(depthRange.value)
    );

}

bookTitleInput.addEventListener("input", refreshBook);

authorInput.addEventListener("input", refreshBook);


// SPINE WIDTH CONTROL

spineWidthRange.addEventListener("input", function () {

    spineWidthValue.textContent =
        this.value + "%";

    if (fullWrapImage) {
        processFullWrap(fullWrapImage);
    }

});


// BACKGROUND CONTROL

bgSelect.addEventListener("change", function () {

    stageWrap.classList.remove(
        "dark",
        "blue"
    );

    if (this.value === "dark") {

        stageWrap.classList.add("dark");

    }

    if (this.value === "blue") {

        stageWrap.classList.add("blue");

    }

});


// DEPTH CONTROL

depthRange.addEventListener("input", function () {

    if (fullWrapImage) {
        processFullWrap(fullWrapImage);
    } else {
        createBook(parseFloat(this.value));
    }

});


// TILT CONTROL

tiltRange.addEventListener("input", function () {

    if (book) {

        book.rotation.x =
            parseFloat(this.value) * 0.02;

    }

});


// DRAG ROTATION

let dragging = false;

let previousX = 0;

let previousY = 0;


renderer.domElement.addEventListener(
    "pointerdown",
    function (event) {

        dragging = true;

        previousX = event.clientX;

        previousY = event.clientY;

        renderer.domElement.setPointerCapture(
            event.pointerId
        );

    }
);


renderer.domElement.addEventListener(
    "pointerup",
    function () {

        dragging = false;

    }
);


renderer.domElement.addEventListener(
    "pointercancel",
    function () {

        dragging = false;

    }
);


renderer.domElement.addEventListener(
    "pointermove",
    function (event) {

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

    }
);


// ZOOM CONTROL

renderer.domElement.addEventListener(
    "wheel",
    function (event) {

        event.preventDefault();

        camera.position.z +=
            event.deltaY * 0.003;

        camera.position.z = THREE.MathUtils.clamp(
            camera.position.z,
            3,
            10
        );

    },
    { passive: false }
);


// EXPORT PNG

exportBtn.addEventListener("click", function () {

    renderer.render(scene, camera);

    const link = document.createElement("a");

    link.download = "3d-book-mockup.png";

    link.href = renderer.domElement.toDataURL(
        "image/png"
    );

    link.click();

});


// RESPONSIVE RESIZE

window.addEventListener("resize", function () {

    const width = holder.clientWidth;

    const height = holder.clientHeight;

    camera.aspect = width / height;

    camera.updateProjectionMatrix();

    renderer.setSize(width, height);

});


// ANIMATION

function animate() {

    requestAnimationFrame(animate);

    if (spinSelect.value === "on" && book) {

        book.rotation.y += 0.01;

    }

    renderer.render(scene, camera);

}

animate();
