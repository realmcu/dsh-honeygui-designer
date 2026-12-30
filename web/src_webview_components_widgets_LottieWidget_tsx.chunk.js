"use strict";
(self["webpackChunkhoneygui_visual_designer"] = self["webpackChunkhoneygui_visual_designer"] || []).push([["src_webview_components_widgets_LottieWidget_tsx"],{

/***/ 86851:
/*!*********************************************************!*\
  !*** ./src/webview/components/widgets/LottieWidget.tsx ***!
  \*********************************************************/
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   LottieWidget: () => (/* binding */ LottieWidget)
/* harmony export */ });
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! react */ 96540);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0___default = /*#__PURE__*/__webpack_require__.n(react__WEBPACK_IMPORTED_MODULE_0__);
/* harmony import */ var lottie_react__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! lottie-react */ 18051);
/* harmony import */ var lottie_react__WEBPACK_IMPORTED_MODULE_1___default = /*#__PURE__*/__webpack_require__.n(lottie_react__WEBPACK_IMPORTED_MODULE_1__);
/* harmony import */ var _hooks_useWebviewUri__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! ../../hooks/useWebviewUri */ 12890);



const LottieWidget = ({ component, style, handlers }) => {
    const src = component.data?.src;
    const autoplay = component.data?.autoplay ?? true;
    const loop = component.data?.loop ?? true;
    // 1. 获取 Webview 可访问的资源路径
    const webviewUri = (0,_hooks_useWebviewUri__WEBPACK_IMPORTED_MODULE_2__.useWebviewUri)(src);
    const [animationData, setAnimationData] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
    const [error, setError] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
    // 2. 加载 Lottie JSON 文件
    (0,react__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
        if (!webviewUri) {
            setAnimationData(null);
            setError(null);
            return;
        }
        setAnimationData(null);
        setError(null);
        fetch(webviewUri)
            .then(async (response) => {
            if (!response.ok) {
                throw new Error(`Failed to load: ${response.statusText}`);
            }
            const text = await response.text();
            try {
                return JSON.parse(text);
            }
            catch (e) {
                throw new Error('Invalid JSON');
            }
        })
            .then((data) => {
            setAnimationData(data);
        })
            .catch((err) => {
            console.error('Error loading lottie:', err);
            setError(err.message);
        });
    }, [webviewUri]);
    // 占位符渲染逻辑（加载中、出错或无源文件时显示）
    const renderPlaceholder = () => (react__WEBPACK_IMPORTED_MODULE_0___default().createElement((react__WEBPACK_IMPORTED_MODULE_0___default().Fragment), null,
        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("span", { style: { fontSize: 32 } }, "\uD83C\uDFAC"),
        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("span", { style: { fontSize: 10, color: 'var(--vscode-descriptionForeground)', marginTop: 4 } }, error ? 'Load Error' : (src ? src.split('/').pop() : 'Lottie')),
        error && (react__WEBPACK_IMPORTED_MODULE_0___default().createElement("span", { style: { fontSize: 9, color: 'var(--vscode-errorForeground)' } }, error)),
        !error && (react__WEBPACK_IMPORTED_MODULE_0___default().createElement("span", { style: { fontSize: 9, color: 'var(--vscode-descriptionForeground)' } },
            autoplay ? '▶' : '⏸',
            " ",
            loop ? '🔁' : ''))));
    // 3. 渲染 Lottie 组件或占位符
    return (react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { style: {
            ...style,
            // 如果成功加载动画，移除背景色和边框以实现所见即所得
            display: animationData ? 'block' : 'flex',
            flexDirection: animationData ? undefined : 'column',
            alignItems: animationData ? undefined : 'center',
            justifyContent: animationData ? undefined : 'center',
            backgroundColor: animationData ? 'transparent' : 'var(--vscode-editor-background)',
            border: animationData ? undefined : '1px dashed var(--vscode-editorWidget-border)',
        }, ...handlers }, animationData ? (react__WEBPACK_IMPORTED_MODULE_0___default().createElement((lottie_react__WEBPACK_IMPORTED_MODULE_1___default()), { animationData: animationData, loop: loop, autoplay: autoplay, style: { width: '100%', height: '100%' } })) : (renderPlaceholder())));
};


/***/ })

}]);
//# sourceMappingURL=src_webview_components_widgets_LottieWidget_tsx.chunk.js.map