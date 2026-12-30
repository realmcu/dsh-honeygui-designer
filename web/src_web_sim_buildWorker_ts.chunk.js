/******/ (() => { // webpackBootstrap
/******/ 	"use strict";
/******/ 	var __webpack_modules__ = ({

/***/ 21964:
/*!*********************************!*\
  !*** ./src/web/sim/fileTree.ts ***!
  \*********************************/
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   treeFromFlat: () => (/* binding */ treeFromFlat)
/* harmony export */ });
function treeFromFlat(flat) {
    const root = {};
    for (const [path, data] of Object.entries(flat)) {
        const parts = path.split('/').filter(Boolean);
        let node = root;
        for (const dir of parts.slice(0, -1)) {
            const next = node[dir];
            node = (typeof next === 'object' && !(next instanceof Uint8Array) ? next : (node[dir] = {}));
        }
        node[parts[parts.length - 1]] = data;
    }
    return root;
}


/***/ }),

/***/ 28659:
/*!**********************************!*\
  !*** ./src/web/sim/buildCore.ts ***!
  \**********************************/
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   LINK_ARGS: () => (/* binding */ LINK_ARGS),
/* harmony export */   PREBUILT_DIR: () => (/* binding */ PREBUILT_DIR),
/* harmony export */   PREBUILT_INDEX: () => (/* binding */ PREBUILT_INDEX),
/* harmony export */   asyncify: () => (/* binding */ asyncify),
/* harmony export */   compileFlags: () => (/* binding */ compileFlags),
/* harmony export */   objectName: () => (/* binding */ objectName),
/* harmony export */   parseHeaderPack: () => (/* binding */ parseHeaderPack),
/* harmony export */   planBuild: () => (/* binding */ planBuild),
/* harmony export */   prebuiltObjectPath: () => (/* binding */ prebuiltObjectPath),
/* harmony export */   prebuiltProjectPath: () => (/* binding */ prebuiltProjectPath),
/* harmony export */   projectKey: () => (/* binding */ projectKey),
/* harmony export */   simScreen: () => (/* binding */ simScreen),
/* harmony export */   unitKeys: () => (/* binding */ unitKeys)
/* harmony export */ });
/* harmony import */ var _hash__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! ./hash */ 30946);

/** wasm-ld 参数（目标文件名追加在后面） */
const LINK_ARGS = [
    'wasm-ld', '-o', 'project.wasm', '-Bdynamic', '--strip-debug', '-shared',
    '--export=__wasm_call_ctors', '--unresolved-symbols=import-dynamic', '--no-export-dynamic', '--stack-first',
];
/** 预编译产物在 sim/ 下的目录与索引 */
const PREBUILT_DIR = 'prebuilt/';
const PREBUILT_INDEX = 'prebuilt/index.json';
function prebuiltObjectPath(key) {
    return `${PREBUILT_DIR}o/${key}.o`;
}
function prebuiltProjectPath(key) {
    return `${PREBUILT_DIR}p/${key}.wasm`;
}
/** project.json 的屏幕参数 → 编译宏。cornerRadius 为 -1 时是圆形屏幕 */
function simScreen(width, height, pixelBits, cornerRadius) {
    return {
        width,
        height,
        pixelBits,
        cornerRadius: cornerRadius < 0 ? Math.floor(Math.min(width, height) / 2) : cornerRadius,
    };
}
/** 编译参数；目录名对应头文件包里的 engine/ sysroot/ clangres/ */
function compileFlags(screen, sourceDirs) {
    return [
        '--target=wasm32-unknown-emscripten', '-fPIC', '-O2', '-std=gnu99', '-nostdinc',
        '-isystem', 'clangres/include', '-isystem', 'sysroot/include/compat', '-isystem', 'sysroot/include',
        '-D_HONEYGUI_SIMULATOR_',
        `-DDRV_LCD_WIDTH=${screen.width}`, `-DDRV_LCD_HEIGHT=${screen.height}`,
        `-DDRV_LCD_CORNER_RADIUS=${screen.cornerRadius}`, `-DDRV_PIXEL_BITS=${screen.pixelBits}`,
        '-I', 'engine', ...sourceDirs.flatMap(dir => ['-I', dir]),
        // 生成代码不是给用户读警告的；真正的错误仍会让编译失败
        '-Wno-everything',
    ];
}
/**
 * 编译计划：工程 src/ 下的每个 .c 是一个单元，另加可选的 app_romfs.c。
 * 单元按路径排序，CI 与浏览器读目录的顺序不同也不影响链接顺序。
 */
function planBuild(sources, screen, romfs) {
    const names = Object.keys(sources).sort();
    const files = {};
    for (const name of names) {
        files[`src/${name}`] = sources[name];
    }
    const sourceDirs = [...new Set(names.map(name => {
            const dir = name.split('/').slice(0, -1).join('/');
            return dir ? `src/${dir}` : 'src';
        }))];
    const units = names.filter(name => name.endsWith('.c')).map(name => ({
        name, path: `src/${name}`, data: sources[name], extra: [],
    }));
    if (romfs) {
        files['app_romfs.c'] = romfs;
        units.push({ name: 'app_romfs.c', path: 'app_romfs.c', data: romfs, extra: ['-O1'] });
    }
    return { files, units, flags: compileFlags(screen, sourceDirs) };
}
function objectName(unit) {
    return `${unit.name.replace(/\//g, '_')}.o`;
}
const INCLUDE = /^[ \t]*#[ \t]*include[ \t]*(?:"([^"]+)"|<([^>]+)>|(\S))/gm;
const decoder = new TextDecoder();
/**
 * 单元依赖的工程头文件（递归）。引擎与系统头文件不在其中，由工具链标识覆盖。
 * 按 clang 的查找顺序在包含者所在目录和 -I 目录里找；找不到的视为引擎/系统头文件。
 * 遇到宏形式的 #include 无法静态判断，返回全部工程头文件。
 */
function headerDeps(unit, plan) {
    const includeDirs = plan.flags.flatMap((flag, i) => flag === '-I' && plan.flags[i + 1].startsWith('src') ? [plan.flags[i + 1]] : []);
    const projectHeaders = Object.keys(plan.files).filter(file => file.endsWith('.h'));
    const found = new Set();
    const pending = [unit.path];
    while (pending.length > 0) {
        const file = pending.pop();
        const text = decoder.decode(plan.files[file]);
        const dir = file.split('/').slice(0, -1).join('/');
        for (const match of text.matchAll(INCLUDE)) {
            if (match[3]) {
                return projectHeaders;
            }
            const name = match[1] ?? match[2];
            const candidates = [...(match[1] && dir ? [dir] : []), ...includeDirs].map(base => normalize(`${base}/${name}`));
            const target = candidates.find(candidate => candidate in plan.files);
            if (target && !found.has(target)) {
                found.add(target);
                pending.push(target);
            }
        }
    }
    return [...found].sort();
}
function normalize(path) {
    const out = [];
    for (const part of path.split('/')) {
        if (part === '..') {
            out.pop();
        }
        else if (part && part !== '.') {
            out.push(part);
        }
    }
    return out.join('/');
}
/**
 * 每个单元的缓存键：工具链标识 + 编译参数 + 源文件 + 它包含的工程头文件。
 * 工具链标识（toolchain.json 的 id）随编译器版本和引擎/系统头文件变化。
 */
async function unitKeys(plan, toolchainId) {
    const flags = plan.flags.join(' ');
    return Promise.all(plan.units.map(unit => {
        const parts = [toolchainId, '\0', flags, ' ', unit.extra.join(' '), '\0', unit.path, '\0', unit.data];
        for (const header of headerDeps(unit, plan)) {
            parts.push('\0', header, '\0', plan.files[header]);
        }
        return (0,_hash__WEBPACK_IMPORTED_MODULE_0__.contentKey)(parts);
    }));
}
/** 整个工程的键：所有单元键 + 链接参数；与预编译索引里的工程键比较 */
function projectKey(plan, keys) {
    return (0,_hash__WEBPACK_IMPORTED_MODULE_0__.contentKey)([LINK_ARGS.join(' '), '\0', ...plan.units.map((unit, i) => `${objectName(unit)}=${keys[i]}\n`)]);
}
/**
 * 引擎每帧在 gui_thread_mdelay() 里经 Asyncify 让出执行权，并用 Asyncify 切换协作线程。
 * 让出时调用栈上的每一层都必须能保存和恢复，而 clang 编出的 project.wasm 没有这层处理：
 * 工程代码调到会让出的函数（例如在 gui_thread_create 建的线程里 gui_thread_mdelay），
 * 恢复时就会报 unreachable。这里对链接产物补做与 emcc -sASYNCIFY 侧模块相同的变换。
 */
function asyncify(lib, wasm) {
    const module = lib.readBinary(wasm);
    try {
        lib.setOptimizeLevel(1);
        // 侧模块使用主模块导出的 Asyncify 状态（emcc 对 SIDE_MODULE 传的也是这个参数）
        lib.setPassArgument('asyncify-import-globals', '1');
        module.runPasses(['asyncify']);
        module.optimize();
        return module.emitBinary();
    }
    finally {
        module.dispose();
    }
}
/**
 * 解析解压后的头文件包（格式见 scripts/prepare-web-sim.js 的 packHeaders）：
 * [4 字节文件数] 然后每个文件 [2 字节路径长度][路径][4 字节内容长度][内容]
 */
function parseHeaderPack(raw) {
    const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const headers = {};
    let offset = 4;
    for (let i = view.getUint32(0, true); i > 0; i--) {
        const nameLength = view.getUint16(offset, true);
        offset += 2;
        const name = decoder.decode(raw.subarray(offset, offset + nameLength));
        offset += nameLength;
        const size = view.getUint32(offset, true);
        offset += 4;
        headers[name] = raw.slice(offset, offset + size);
        offset += size;
    }
    return headers;
}


/***/ }),

/***/ 30946:
/*!*****************************!*\
  !*** ./src/web/sim/hash.ts ***!
  \*****************************/
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   contentKey: () => (/* binding */ contentKey)
/* harmony export */ });
/**
 * 目标文件缓存与预编译产物的键：若干段内容的 SHA-256。
 * 页面、Worker 与 Node（CI 预编译）中 crypto.subtle 都可用，三处算出的键一致；
 * 不可用时（非安全上下文）退化为长度 + 抽样的弱指纹，只在本次会话的内存缓存里使用，
 * 不会与预编译产物的键相同。
 */
async function contentKey(parts) {
    const encoder = new TextEncoder();
    const bytes = parts.map(part => typeof part === 'string' ? encoder.encode(part) : part);
    if (globalThis.crypto?.subtle) {
        const joined = new Uint8Array(bytes.reduce((sum, part) => sum + part.length, 0));
        let offset = 0;
        for (const part of bytes) {
            joined.set(part, offset);
            offset += part.length;
        }
        const digest = await globalThis.crypto.subtle.digest('SHA-256', joined);
        return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 2166136261;
    let length = 0;
    for (const data of bytes) {
        length += data.length;
        const step = Math.max(1, Math.floor(data.length / 4096));
        for (let i = 0; i < data.length; i += step) {
            h = Math.imul(h ^ data[i], 16777619);
        }
    }
    return `weak-${length}-${(h >>> 0).toString(16)}`;
}


/***/ })

/******/ 	});
/************************************************************************/
/******/ 	// The module cache
/******/ 	var __webpack_module_cache__ = {};
/******/ 	
/******/ 	// The require function
/******/ 	function __webpack_require__(moduleId) {
/******/ 		// Check if module is in cache
/******/ 		var cachedModule = __webpack_module_cache__[moduleId];
/******/ 		if (cachedModule !== undefined) {
/******/ 			return cachedModule.exports;
/******/ 		}
/******/ 		// Create a new module (and put it into the cache)
/******/ 		var module = __webpack_module_cache__[moduleId] = {
/******/ 			// no module.id needed
/******/ 			// no module.loaded needed
/******/ 			exports: {}
/******/ 		};
/******/ 	
/******/ 		// Execute the module function
/******/ 		__webpack_modules__[moduleId](module, module.exports, __webpack_require__);
/******/ 	
/******/ 		// Return the exports of the module
/******/ 		return module.exports;
/******/ 	}
/******/ 	
/************************************************************************/
/******/ 	/* webpack/runtime/define property getters */
/******/ 	(() => {
/******/ 		// define getter functions for harmony exports
/******/ 		__webpack_require__.d = (exports, definition) => {
/******/ 			for(var key in definition) {
/******/ 				if(__webpack_require__.o(definition, key) && !__webpack_require__.o(exports, key)) {
/******/ 					Object.defineProperty(exports, key, { enumerable: true, get: definition[key] });
/******/ 				}
/******/ 			}
/******/ 		};
/******/ 	})();
/******/ 	
/******/ 	/* webpack/runtime/hasOwnProperty shorthand */
/******/ 	(() => {
/******/ 		__webpack_require__.o = (obj, prop) => (Object.prototype.hasOwnProperty.call(obj, prop))
/******/ 	})();
/******/ 	
/******/ 	/* webpack/runtime/make namespace object */
/******/ 	(() => {
/******/ 		// define __esModule on exports
/******/ 		__webpack_require__.r = (exports) => {
/******/ 			if(typeof Symbol !== 'undefined' && Symbol.toStringTag) {
/******/ 				Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
/******/ 			}
/******/ 			Object.defineProperty(exports, '__esModule', { value: true });
/******/ 		};
/******/ 	})();
/******/ 	
/************************************************************************/
var __webpack_exports__ = {};
// This entry needs to be wrapped in an IIFE because it needs to be isolated against other modules in the chunk.
(() => {
/*!************************************!*\
  !*** ./src/web/sim/buildWorker.ts ***!
  \************************************/
__webpack_require__.r(__webpack_exports__);
/* harmony import */ var _fileTree__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! ./fileTree */ 21964);
/* harmony import */ var _buildCore__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! ./buildCore */ 28659);


const ctx = self;
const post = (message, transfer = []) => ctx.postMessage(message, transfer);
/** 目标文件缓存：键见 buildCore.unitKeys */
const objectCache = new Map();
/** 工具链头文件（引擎头 + 系统头）是否已加载，以及对应的基址 */
let toolchain;
let compiler;
let compilerBase;
let binaryen;
/** 大文件下载失败时的重试次数。慢速链路上一次断线不该让整次仿真作废 */
const FETCH_ATTEMPTS = 3;
/** 下载进度消息的最小间隔字节数 */
const TRANSFER_REPORT_STEP = 512 * 1024;
/** 服务器明确回了一个错误状态码：重试没有意义，直接失败 */
class FetchStatusError extends Error {
}
/**
 * 取字节。report 为 true 时（编译器、头文件这类几十 MB 的文件）按块汇报进度；
 * 网络层的失败（典型是「Failed to fetch」）重试几次，仍然失败时补上文件名，
 * 否则界面上只有浏览器那句无法定位的原文。
 */
async function fetchBytes(url, report = false) {
    const name = url.split('/').pop() || url;
    let lastError;
    for (let attempt = 0; attempt < FETCH_ATTEMPTS; attempt++) {
        try {
            const response = await fetch(url);
            if (!response.ok) {
                throw new FetchStatusError(`${response.status} ${url}`);
            }
            const total = Number(response.headers.get('Content-Length')) || 0;
            if (!report || !response.body) {
                return new Uint8Array(await response.arrayBuffer());
            }
            const reader = response.body.getReader();
            const chunks = [];
            let loaded = 0;
            let reported = 0;
            for (;;) {
                const { done, value } = await reader.read();
                if (done) {
                    break;
                }
                chunks.push(value);
                loaded += value.length;
                // 每 512 KB 报一次，避免几十 MB 的下载发出过多消息
                if (loaded - reported >= TRANSFER_REPORT_STEP) {
                    reported = loaded;
                    post({ type: 'transfer', file: name, loaded, total });
                }
            }
            if (loaded !== reported) {
                post({ type: 'transfer', file: name, loaded, total });
            }
            const bytes = new Uint8Array(loaded);
            let offset = 0;
            for (const chunk of chunks) {
                bytes.set(chunk, offset);
                offset += chunk.length;
            }
            return bytes;
        }
        catch (error) {
            if (error instanceof FetchStatusError) {
                throw error;
            }
            lastError = error;
        }
    }
    throw new Error(`Failed to download ${name}: ${describeError(lastError)}`);
}
async function loadCompiler(base) {
    if (compiler && compilerBase === base) {
        return compiler;
    }
    // 动态 import：这个 URL 在运行时才确定（编译器文件不随首屏下载）。
    // 这个 import 会连带加载 llvm.core*.wasm 与 llvm-resources.tar（合计约 30 MB），
    // 网络层失败时它只抛浏览器原文，所以在这里补上文件名
    try {
        compiler = await import(/* webpackIgnore: true */ new URL('clang/bundle.js', base).href);
    }
    catch (error) {
        throw new Error(`Failed to download the compiler (clang): ${describeError(error)}`);
    }
    compilerBase = base;
    return compiler;
}
async function loadBinaryen(base) {
    if (binaryen && binaryen.base === base) {
        return binaryen.module;
    }
    let imported;
    try {
        imported = await import(/* webpackIgnore: true */ new URL('binaryen/index.js', base).href);
    }
    catch (error) {
        throw new Error(`Failed to download binaryen: ${describeError(error)}`);
    }
    binaryen = { base, module: imported.default };
    return binaryen.module;
}
/** 头文件包格式见 scripts/prepare-web-sim.js 的 packHeaders：整体 deflate */
async function loadToolchain(base) {
    if (toolchain && toolchain.base === base) {
        return toolchain.headers;
    }
    const compressed = await fetchBytes(new URL('toolchain.pack', base).href, true);
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const headers = (0,_buildCore__WEBPACK_IMPORTED_MODULE_1__.parseHeaderPack)(new Uint8Array(await new Response(stream).arrayBuffer()));
    toolchain = { base, headers };
    return headers;
}
/** 预编译目标文件；取不到（例如站点刚更新）时返回 undefined，改为现场编译 */
async function fetchPrebuilt(base, key) {
    try {
        const object = await fetchBytes(new URL((0,_buildCore__WEBPACK_IMPORTED_MODULE_1__.prebuiltObjectPath)(key), base).href);
        return object.length > 0 ? object : undefined;
    }
    catch {
        return undefined;
    }
}
async function build(request) {
    const timings = {};
    const lap = (name, since) => { timings[name] = Math.round(performance.now() - since); };
    const base = request.toolchainBase;
    const plan = (0,_buildCore__WEBPACK_IMPORTED_MODULE_1__.planBuild)(request.sources, request.screen, request.romfs);
    if (request.keys.length !== plan.units.length) {
        throw new Error('Build request keys do not match the compile units');
    }
    const available = new Set(request.prebuilt);
    const objects = {};
    let reused = 0;
    let downloaded = 0;
    // 1. 缓存与预编译产物
    let t = performance.now();
    const missing = [];
    await Promise.all(plan.units.map(async (unit, index) => {
        const key = request.keys[index];
        let object = objectCache.get(key);
        if (object) {
            reused++;
        }
        else if (available.has(key) && (object = await fetchPrebuilt(base, key))) {
            objectCache.set(key, object);
            downloaded++;
        }
        else {
            missing.push(index);
            return;
        }
        objects[(0,_buildCore__WEBPACK_IMPORTED_MODULE_1__.objectName)(unit)] = object;
    }));
    lap('prebuilt', t);
    // 2. 现场编译剩下的单元（这时才下载编译器与头文件）
    t = performance.now();
    post({ type: 'progress', phase: 'download', done: 0, total: 0 });
    const [clang, headers, wasmOpt] = await Promise.all([
        loadCompiler(base),
        missing.length > 0 ? loadToolchain(base) : Promise.resolve({}),
        loadBinaryen(base),
    ]);
    lap('load toolchain', t);
    t = performance.now();
    missing.sort((a, b) => a - b);
    const tree = missing.length > 0 ? (0,_fileTree__WEBPACK_IMPORTED_MODULE_0__.treeFromFlat)({ ...headers, ...plan.files }) : {};
    for (const [done, index] of missing.entries()) {
        const unit = plan.units[index];
        post({ type: 'progress', phase: unit.name === 'app_romfs.c' ? 'romfs' : 'compile', done, total: missing.length, file: unit.name });
        const out = await clang.runClang(['clang', ...plan.flags, ...unit.extra, '-c', unit.path, '-o', 'out.o'], tree);
        const object = out['out.o'];
        if (!object || object.length === 0) {
            throw new Error(`Compiler produced no output for ${unit.name}`);
        }
        objectCache.set(request.keys[index], object);
        objects[(0,_buildCore__WEBPACK_IMPORTED_MODULE_1__.objectName)(unit)] = object;
    }
    lap('compile', t);
    timings.compiled = missing.length;
    timings.reused = reused;
    timings.downloaded = downloaded;
    post({ type: 'progress', phase: 'compile', done: missing.length, total: missing.length });
    // 3. 链接（顺序与 CI 预编译一致：按单元顺序）
    t = performance.now();
    post({ type: 'progress', phase: 'link', done: 0, total: 1 });
    const ordered = {};
    for (const unit of plan.units) {
        ordered[(0,_buildCore__WEBPACK_IMPORTED_MODULE_1__.objectName)(unit)] = objects[(0,_buildCore__WEBPACK_IMPORTED_MODULE_1__.objectName)(unit)];
    }
    const linked = await clang.runLLVM([..._buildCore__WEBPACK_IMPORTED_MODULE_1__.LINK_ARGS, ...Object.keys(ordered)], ordered);
    lap('link', t);
    t = performance.now();
    const project = (0,_buildCore__WEBPACK_IMPORTED_MODULE_1__.asyncify)(wasmOpt, linked['project.wasm']);
    lap('asyncify', t);
    post({ type: 'done', project, timings }, [project.buffer]);
}
ctx.onmessage = async ({ data }) => {
    if (data.cmd !== 'build') {
        return;
    }
    try {
        await build(data);
    }
    catch (error) {
        post({ type: 'error', message: describeError(error) });
    }
};
/** clang 的诊断信息在抛出的 Exit 错误里（stderr 内容经 console.log 输出），这里尽量提取可读文本 */
function describeError(error) {
    if (error instanceof Error) {
        return error.message;
    }
    return String(error);
}

})();

/******/ })()
;
//# sourceMappingURL=src_web_sim_buildWorker_ts.chunk.js.map