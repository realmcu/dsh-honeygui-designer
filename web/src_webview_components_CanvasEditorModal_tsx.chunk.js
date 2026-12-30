"use strict";
(self["webpackChunkhoneygui_visual_designer"] = self["webpackChunkhoneygui_visual_designer"] || []).push([["src_webview_components_CanvasEditorModal_tsx"],{

/***/ 84:
/*!********************************************************************************************!*\
  !*** ./node_modules/css-loader/dist/cjs.js!./src/webview/components/CanvasEditorModal.css ***!
  \********************************************************************************************/
/***/ ((module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
/* harmony import */ var _node_modules_css_loader_dist_runtime_sourceMaps_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! ../../../node_modules/css-loader/dist/runtime/sourceMaps.js */ 71354);
/* harmony import */ var _node_modules_css_loader_dist_runtime_sourceMaps_js__WEBPACK_IMPORTED_MODULE_0___default = /*#__PURE__*/__webpack_require__.n(_node_modules_css_loader_dist_runtime_sourceMaps_js__WEBPACK_IMPORTED_MODULE_0__);
/* harmony import */ var _node_modules_css_loader_dist_runtime_api_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! ../../../node_modules/css-loader/dist/runtime/api.js */ 76314);
/* harmony import */ var _node_modules_css_loader_dist_runtime_api_js__WEBPACK_IMPORTED_MODULE_1___default = /*#__PURE__*/__webpack_require__.n(_node_modules_css_loader_dist_runtime_api_js__WEBPACK_IMPORTED_MODULE_1__);
// Imports


var ___CSS_LOADER_EXPORT___ = _node_modules_css_loader_dist_runtime_api_js__WEBPACK_IMPORTED_MODULE_1___default()((_node_modules_css_loader_dist_runtime_sourceMaps_js__WEBPACK_IMPORTED_MODULE_0___default()));
// Module
___CSS_LOADER_EXPORT___.push([module.id, `.canvas-editor-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.3);
  z-index: 1000;
}

.canvas-editor-modal {
  position: absolute;
  background: var(--vscode-editor-background);
  border: 1px solid var(--vscode-panel-border);
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
  overflow: hidden;
}

/* 标题栏 */
.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  background: var(--vscode-titleBar-activeBackground);
  cursor: move;
  user-select: none;
}

.modal-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--vscode-titleBar-activeForeground);
}

.modal-close {
  background: none;
  border: none;
  color: var(--vscode-titleBar-activeForeground);
  font-size: 18px;
  cursor: pointer;
  padding: 0 4px;
  line-height: 1;
}

.modal-close:hover {
  color: var(--vscode-errorForeground);
}

/* Tab 切换 */
.modal-tabs {
  display: flex;
  border-bottom: 1px solid var(--vscode-panel-border);
  background: var(--vscode-sideBar-background);
}

.tab-btn {
  flex: 1;
  padding: 8px 16px;
  background: none;
  border: none;
  color: var(--vscode-foreground);
  cursor: pointer;
  font-size: 12px;
  opacity: 0.7;
  transition: opacity 0.2s, background 0.2s;
}

.tab-btn:hover {
  opacity: 1;
  background: var(--vscode-list-hoverBackground);
}

.tab-btn.active {
  opacity: 1;
  background: var(--vscode-editor-background);
  border-bottom: 2px solid var(--vscode-focusBorder);
}

/* 内容区域 */
.modal-content {
  flex: 1;
  overflow: hidden;
  display: flex;
}

/* 文本编辑器模式 */
.text-editor {
  display: flex;
  flex: 1;
  gap: 8px;
  padding: 8px;
}

.svg-textarea {
  flex: 1;
  resize: none;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 1px solid var(--vscode-input-border);
  border-radius: 4px;
  padding: 8px;
  font-family: 'Consolas', 'Monaco', monospace;
  font-size: 12px;
  line-height: 1.5;
}

.svg-textarea:focus {
  outline: none;
  border-color: var(--vscode-focusBorder);
}

.svg-textarea::placeholder {
  color: var(--vscode-input-placeholderForeground);
}

/* SVG 预览 */
.svg-preview {
  flex: 1;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--vscode-panel-border);
  border-radius: 4px;
  overflow: hidden;
}

.preview-label {
  padding: 4px 8px;
  font-size: 11px;
  color: var(--vscode-descriptionForeground);
  background: var(--vscode-sideBar-background);
  border-bottom: 1px solid var(--vscode-panel-border);
}

.preview-content {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px;
  background: #ffffff;
  overflow: auto;
}

.preview-content svg {
  max-width: 100%;
  max-height: 100%;
}

/* 设计器模式 */
.designer-editor {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.designer-toolbar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 8px;
  background: var(--vscode-sideBar-background);
  border-bottom: 1px solid var(--vscode-panel-border);
  overflow-x: auto;
  flex-wrap: wrap;
}

.toolbar-group {
  display: flex;
  align-items: center;
  gap: 4px;
}

.tool-btn {
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--vscode-button-secondaryBackground);
  color: var(--vscode-button-secondaryForeground);
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-size: 14px;
  flex-shrink: 0;
}

.tool-btn:hover:not(:disabled) {
  background: var(--vscode-button-secondaryHoverBackground);
}

.tool-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.tool-btn.active {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
}

.toolbar-separator {
  width: 1px;
  height: 20px;
  background: var(--vscode-panel-border);
  margin: 0 4px;
  flex-shrink: 0;
}

.color-picker {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--vscode-foreground);
}

.color-picker input[type="color"] {
  width: 24px;
  height: 24px;
  padding: 0;
  border: 1px solid var(--vscode-panel-border);
  border-radius: 4px;
  cursor: pointer;
}

.stroke-width {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--vscode-foreground);
}

.stroke-width input[type="number"] {
  width: 50px;
  padding: 2px 4px;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 1px solid var(--vscode-input-border);
  border-radius: 2px;
  font-size: 11px;
}

.toolbar-group select {
  padding: 2px 4px;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 1px solid var(--vscode-input-border);
  border-radius: 2px;
  font-size: 11px;
  cursor: pointer;
}

.fabric-container {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #e0e0e0;
  overflow: auto;
}

.fabric-container canvas {
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}

/* 底部按钮 */
.modal-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-top: 1px solid var(--vscode-panel-border);
  background: var(--vscode-sideBar-background);
}

.footer-right {
  display: flex;
  gap: 8px;
}

.btn-import,
.btn-cancel,
.btn-save {
  padding: 6px 12px;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
  border: none;
}

.btn-import {
  background: var(--vscode-button-secondaryBackground);
  color: var(--vscode-button-secondaryForeground);
}

.btn-import:hover {
  background: var(--vscode-button-secondaryHoverBackground);
}

.btn-cancel {
  background: var(--vscode-button-secondaryBackground);
  color: var(--vscode-button-secondaryForeground);
}

.btn-cancel:hover {
  background: var(--vscode-button-secondaryHoverBackground);
}

.btn-save {
  background: var(--vscode-button-background);
  color: var(--vscode-button-foreground);
}

.btn-save:hover {
  background: var(--vscode-button-hoverBackground);
}

/* 调整大小手柄 */
.resize-handle {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 16px;
  height: 16px;
  cursor: se-resize;
  background: linear-gradient(
    135deg,
    transparent 50%,
    var(--vscode-panel-border) 50%,
    var(--vscode-panel-border) 60%,
    transparent 60%,
    transparent 70%,
    var(--vscode-panel-border) 70%,
    var(--vscode-panel-border) 80%,
    transparent 80%
  );
}
`, "",{"version":3,"sources":["webpack://./src/webview/components/CanvasEditorModal.css"],"names":[],"mappings":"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","sourcesContent":[".canvas-editor-overlay {\r\n  position: fixed;\r\n  top: 0;\r\n  left: 0;\r\n  right: 0;\r\n  bottom: 0;\r\n  background: rgba(0, 0, 0, 0.3);\r\n  z-index: 1000;\r\n}\r\n\r\n.canvas-editor-modal {\r\n  position: absolute;\r\n  background: var(--vscode-editor-background);\r\n  border: 1px solid var(--vscode-panel-border);\r\n  border-radius: 8px;\r\n  display: flex;\r\n  flex-direction: column;\r\n  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);\r\n  overflow: hidden;\r\n}\r\n\r\n/* 标题栏 */\r\n.modal-header {\r\n  display: flex;\r\n  align-items: center;\r\n  justify-content: space-between;\r\n  padding: 8px 12px;\r\n  background: var(--vscode-titleBar-activeBackground);\r\n  cursor: move;\r\n  user-select: none;\r\n}\r\n\r\n.modal-title {\r\n  font-size: 13px;\r\n  font-weight: 500;\r\n  color: var(--vscode-titleBar-activeForeground);\r\n}\r\n\r\n.modal-close {\r\n  background: none;\r\n  border: none;\r\n  color: var(--vscode-titleBar-activeForeground);\r\n  font-size: 18px;\r\n  cursor: pointer;\r\n  padding: 0 4px;\r\n  line-height: 1;\r\n}\r\n\r\n.modal-close:hover {\r\n  color: var(--vscode-errorForeground);\r\n}\r\n\r\n/* Tab 切换 */\r\n.modal-tabs {\r\n  display: flex;\r\n  border-bottom: 1px solid var(--vscode-panel-border);\r\n  background: var(--vscode-sideBar-background);\r\n}\r\n\r\n.tab-btn {\r\n  flex: 1;\r\n  padding: 8px 16px;\r\n  background: none;\r\n  border: none;\r\n  color: var(--vscode-foreground);\r\n  cursor: pointer;\r\n  font-size: 12px;\r\n  opacity: 0.7;\r\n  transition: opacity 0.2s, background 0.2s;\r\n}\r\n\r\n.tab-btn:hover {\r\n  opacity: 1;\r\n  background: var(--vscode-list-hoverBackground);\r\n}\r\n\r\n.tab-btn.active {\r\n  opacity: 1;\r\n  background: var(--vscode-editor-background);\r\n  border-bottom: 2px solid var(--vscode-focusBorder);\r\n}\r\n\r\n/* 内容区域 */\r\n.modal-content {\r\n  flex: 1;\r\n  overflow: hidden;\r\n  display: flex;\r\n}\r\n\r\n/* 文本编辑器模式 */\r\n.text-editor {\r\n  display: flex;\r\n  flex: 1;\r\n  gap: 8px;\r\n  padding: 8px;\r\n}\r\n\r\n.svg-textarea {\r\n  flex: 1;\r\n  resize: none;\r\n  background: var(--vscode-input-background);\r\n  color: var(--vscode-input-foreground);\r\n  border: 1px solid var(--vscode-input-border);\r\n  border-radius: 4px;\r\n  padding: 8px;\r\n  font-family: 'Consolas', 'Monaco', monospace;\r\n  font-size: 12px;\r\n  line-height: 1.5;\r\n}\r\n\r\n.svg-textarea:focus {\r\n  outline: none;\r\n  border-color: var(--vscode-focusBorder);\r\n}\r\n\r\n.svg-textarea::placeholder {\r\n  color: var(--vscode-input-placeholderForeground);\r\n}\r\n\r\n/* SVG 预览 */\r\n.svg-preview {\r\n  flex: 1;\r\n  display: flex;\r\n  flex-direction: column;\r\n  border: 1px solid var(--vscode-panel-border);\r\n  border-radius: 4px;\r\n  overflow: hidden;\r\n}\r\n\r\n.preview-label {\r\n  padding: 4px 8px;\r\n  font-size: 11px;\r\n  color: var(--vscode-descriptionForeground);\r\n  background: var(--vscode-sideBar-background);\r\n  border-bottom: 1px solid var(--vscode-panel-border);\r\n}\r\n\r\n.preview-content {\r\n  flex: 1;\r\n  display: flex;\r\n  align-items: center;\r\n  justify-content: center;\r\n  padding: 8px;\r\n  background: #ffffff;\r\n  overflow: auto;\r\n}\r\n\r\n.preview-content svg {\r\n  max-width: 100%;\r\n  max-height: 100%;\r\n}\r\n\r\n/* 设计器模式 */\r\n.designer-editor {\r\n  flex: 1;\r\n  display: flex;\r\n  flex-direction: column;\r\n  overflow: hidden;\r\n}\r\n\r\n.designer-toolbar {\r\n  display: flex;\r\n  align-items: center;\r\n  gap: 4px;\r\n  padding: 6px 8px;\r\n  background: var(--vscode-sideBar-background);\r\n  border-bottom: 1px solid var(--vscode-panel-border);\r\n  overflow-x: auto;\r\n  flex-wrap: wrap;\r\n}\r\n\r\n.toolbar-group {\r\n  display: flex;\r\n  align-items: center;\r\n  gap: 4px;\r\n}\r\n\r\n.tool-btn {\r\n  width: 28px;\r\n  height: 28px;\r\n  display: flex;\r\n  align-items: center;\r\n  justify-content: center;\r\n  background: var(--vscode-button-secondaryBackground);\r\n  color: var(--vscode-button-secondaryForeground);\r\n  border: none;\r\n  border-radius: 4px;\r\n  cursor: pointer;\r\n  font-size: 14px;\r\n  flex-shrink: 0;\r\n}\r\n\r\n.tool-btn:hover:not(:disabled) {\r\n  background: var(--vscode-button-secondaryHoverBackground);\r\n}\r\n\r\n.tool-btn:disabled {\r\n  opacity: 0.4;\r\n  cursor: not-allowed;\r\n}\r\n\r\n.tool-btn.active {\r\n  background: var(--vscode-button-background);\r\n  color: var(--vscode-button-foreground);\r\n}\r\n\r\n.toolbar-separator {\r\n  width: 1px;\r\n  height: 20px;\r\n  background: var(--vscode-panel-border);\r\n  margin: 0 4px;\r\n  flex-shrink: 0;\r\n}\r\n\r\n.color-picker {\r\n  display: flex;\r\n  align-items: center;\r\n  gap: 4px;\r\n  font-size: 11px;\r\n  color: var(--vscode-foreground);\r\n}\r\n\r\n.color-picker input[type=\"color\"] {\r\n  width: 24px;\r\n  height: 24px;\r\n  padding: 0;\r\n  border: 1px solid var(--vscode-panel-border);\r\n  border-radius: 4px;\r\n  cursor: pointer;\r\n}\r\n\r\n.stroke-width {\r\n  display: flex;\r\n  align-items: center;\r\n  gap: 4px;\r\n  font-size: 11px;\r\n  color: var(--vscode-foreground);\r\n}\r\n\r\n.stroke-width input[type=\"number\"] {\r\n  width: 50px;\r\n  padding: 2px 4px;\r\n  background: var(--vscode-input-background);\r\n  color: var(--vscode-input-foreground);\r\n  border: 1px solid var(--vscode-input-border);\r\n  border-radius: 2px;\r\n  font-size: 11px;\r\n}\r\n\r\n.toolbar-group select {\r\n  padding: 2px 4px;\r\n  background: var(--vscode-input-background);\r\n  color: var(--vscode-input-foreground);\r\n  border: 1px solid var(--vscode-input-border);\r\n  border-radius: 2px;\r\n  font-size: 11px;\r\n  cursor: pointer;\r\n}\r\n\r\n.fabric-container {\r\n  flex: 1;\r\n  display: flex;\r\n  align-items: center;\r\n  justify-content: center;\r\n  background: #e0e0e0;\r\n  overflow: auto;\r\n}\r\n\r\n.fabric-container canvas {\r\n  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);\r\n}\r\n\r\n/* 底部按钮 */\r\n.modal-footer {\r\n  display: flex;\r\n  align-items: center;\r\n  justify-content: space-between;\r\n  padding: 8px 12px;\r\n  border-top: 1px solid var(--vscode-panel-border);\r\n  background: var(--vscode-sideBar-background);\r\n}\r\n\r\n.footer-right {\r\n  display: flex;\r\n  gap: 8px;\r\n}\r\n\r\n.btn-import,\r\n.btn-cancel,\r\n.btn-save {\r\n  padding: 6px 12px;\r\n  border-radius: 4px;\r\n  font-size: 12px;\r\n  cursor: pointer;\r\n  border: none;\r\n}\r\n\r\n.btn-import {\r\n  background: var(--vscode-button-secondaryBackground);\r\n  color: var(--vscode-button-secondaryForeground);\r\n}\r\n\r\n.btn-import:hover {\r\n  background: var(--vscode-button-secondaryHoverBackground);\r\n}\r\n\r\n.btn-cancel {\r\n  background: var(--vscode-button-secondaryBackground);\r\n  color: var(--vscode-button-secondaryForeground);\r\n}\r\n\r\n.btn-cancel:hover {\r\n  background: var(--vscode-button-secondaryHoverBackground);\r\n}\r\n\r\n.btn-save {\r\n  background: var(--vscode-button-background);\r\n  color: var(--vscode-button-foreground);\r\n}\r\n\r\n.btn-save:hover {\r\n  background: var(--vscode-button-hoverBackground);\r\n}\r\n\r\n/* 调整大小手柄 */\r\n.resize-handle {\r\n  position: absolute;\r\n  right: 0;\r\n  bottom: 0;\r\n  width: 16px;\r\n  height: 16px;\r\n  cursor: se-resize;\r\n  background: linear-gradient(\r\n    135deg,\r\n    transparent 50%,\r\n    var(--vscode-panel-border) 50%,\r\n    var(--vscode-panel-border) 60%,\r\n    transparent 60%,\r\n    transparent 70%,\r\n    var(--vscode-panel-border) 70%,\r\n    var(--vscode-panel-border) 80%,\r\n    transparent 80%\r\n  );\r\n}\r\n"],"sourceRoot":""}]);
// Exports
/* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = (___CSS_LOADER_EXPORT___);


/***/ }),

/***/ 7244:
/*!******************************************************!*\
  !*** ./src/webview/components/CanvasEditorModal.tsx ***!
  \******************************************************/
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   CanvasEditorModal: () => (/* binding */ CanvasEditorModal)
/* harmony export */ });
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! react */ 96540);
/* harmony import */ var react__WEBPACK_IMPORTED_MODULE_0___default = /*#__PURE__*/__webpack_require__.n(react__WEBPACK_IMPORTED_MODULE_0__);
/* harmony import */ var fabric__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! fabric */ 78663);
/* harmony import */ var _i18n__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! ../i18n */ 23602);
/* harmony import */ var _NumberInput__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! ./NumberInput */ 75879);
/* harmony import */ var _CanvasEditorModal_css__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(/*! ./CanvasEditorModal.css */ 15989);





/**
 * Canvas SVG 编辑器弹窗
 * 支持 SVG 文本编辑和 Fabric.js 设计器两种模式
 */
const CanvasEditorModal = ({ isOpen, initialSvg, onSave, onClose, }) => {
    const [mode, setMode] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)('text');
    const [svgContent, setSvgContent] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)(initialSvg);
    const [position, setPosition] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)({ x: 100, y: 50 });
    const [size, setSize] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)({ width: 800, height: 600 });
    const [isDragging, setIsDragging] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
    const [isResizing, setIsResizing] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
    const [dragOffset, setDragOffset] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)({ x: 0, y: 0 });
    // Fabric.js 状态
    const [fabricCanvas, setFabricCanvas] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
    const [currentTool, setCurrentTool] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)('select');
    const [strokeColor, setStrokeColor] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)('#000000');
    const [fillColor, setFillColor] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)('#ffffff');
    const [strokeWidth, setStrokeWidth] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)(2);
    const [gradientType, setGradientType] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)('none');
    const [gradientColor1, setGradientColor1] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)('#ffffff');
    const [gradientColor2, setGradientColor2] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)('#000000');
    const [history, setHistory] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)([]);
    const [historyStep, setHistoryStep] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)(-1);
    const [showLayerPanel, setShowLayerPanel] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
    const [strokeDashArray, setStrokeDashArray] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)([]);
    const [strokeLineCap, setStrokeLineCap] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)('butt');
    const [opacity, setOpacity] = (0,react__WEBPACK_IMPORTED_MODULE_0__.useState)(1);
    const modalRef = (0,react__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
    const fabricCanvasRef = (0,react__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
    const textareaRef = (0,react__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
    // 初始化内容
    (0,react__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
        if (isOpen) {
            setSvgContent(initialSvg);
        }
        else {
            // 关闭时清理 Fabric.js
            if (fabricCanvas) {
                try {
                    fabricCanvas.dispose();
                }
                catch (e) {
                    // 忽略 dispose 错误（元素可能已被移除）
                }
                setFabricCanvas(null);
            }
        }
    }, [isOpen, initialSvg]);
    // 初始化 Fabric.js
    (0,react__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
        if (isOpen && mode === 'designer' && fabricCanvasRef.current && !fabricCanvas) {
            // 延迟初始化，确保 DOM 已渲染
            const timer = setTimeout(() => {
                initFabricCanvas();
            }, 100);
            return () => clearTimeout(timer);
        }
        return undefined;
    }, [isOpen, mode, fabricCanvas]);
    const initFabricCanvas = () => {
        if (!fabricCanvasRef.current)
            return;
        const canvas = new fabric__WEBPACK_IMPORTED_MODULE_1__.Canvas(fabricCanvasRef.current, {
            width: size.width - 40,
            height: size.height - 180,
            backgroundColor: '#ffffff',
            selection: true,
        });
        // 如果有初始 SVG，加载它
        if (svgContent) {
            fabric__WEBPACK_IMPORTED_MODULE_1__.loadSVGFromString(svgContent).then((result) => {
                const objects = result.objects.filter((o) => o !== null);
                if (objects.length > 0) {
                    const group = fabric__WEBPACK_IMPORTED_MODULE_1__.util.groupSVGElements(objects, result.options);
                    canvas.add(group);
                    canvas.renderAll();
                }
            });
        }
        // 自由绘制模式
        canvas.isDrawingMode = false;
        if (canvas.freeDrawingBrush) {
            canvas.freeDrawingBrush.color = strokeColor;
            canvas.freeDrawingBrush.width = strokeWidth;
        }
        setFabricCanvas(canvas);
    };
    // 工具切换
    (0,react__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
        if (!fabricCanvas)
            return;
        fabricCanvas.isDrawingMode = currentTool === 'path';
        fabricCanvas.selection = currentTool === 'select';
        if (fabricCanvas.freeDrawingBrush) {
            fabricCanvas.freeDrawingBrush.color = strokeColor;
            fabricCanvas.freeDrawingBrush.width = strokeWidth;
        }
    }, [currentTool, fabricCanvas, strokeColor, strokeWidth]);
    // 键盘快捷键
    (0,react__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
        if (!fabricCanvas || !isOpen)
            return;
        const handleKeyDown = (e) => {
            // 如果焦点在输入框，不处理快捷键
            const target = e.target;
            if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
                return;
            const canvas = fabricCanvas;
            // Delete
            if (e.key === 'Delete' || e.key === 'Backspace') {
                e.preventDefault();
                const active = canvas.getActiveObjects();
                if (active.length > 0) {
                    active.forEach((obj) => canvas.remove(obj));
                    canvas.discardActiveObject();
                    canvas.renderAll();
                }
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [fabricCanvas, isOpen]);
    // 添加图形
    const addShape = (tool) => {
        if (!fabricCanvas)
            return;
        let shape;
        const centerX = fabricCanvas.width / 2;
        const centerY = fabricCanvas.height / 2;
        // 创建渐变
        const createGradient = (width, height) => {
            if (gradientType === 'none')
                return fillColor;
            if (gradientType === 'linear') {
                return new fabric__WEBPACK_IMPORTED_MODULE_1__.Gradient({
                    type: 'linear',
                    coords: { x1: 0, y1: 0, x2: width, y2: 0 },
                    colorStops: [
                        { offset: 0, color: gradientColor1 },
                        { offset: 1, color: gradientColor2 }
                    ]
                });
            }
            else {
                return new fabric__WEBPACK_IMPORTED_MODULE_1__.Gradient({
                    type: 'radial',
                    coords: {
                        x1: width / 2, y1: height / 2, r1: 0,
                        x2: width / 2, y2: height / 2, r2: Math.max(width, height) / 2
                    },
                    colorStops: [
                        { offset: 0, color: gradientColor1 },
                        { offset: 1, color: gradientColor2 }
                    ]
                });
            }
        };
        const commonProps = {
            stroke: strokeColor,
            strokeWidth: strokeWidth,
            strokeDashArray: strokeDashArray,
            strokeLineCap: strokeLineCap,
            opacity: opacity,
        };
        switch (tool) {
            case 'rect':
                shape = new fabric__WEBPACK_IMPORTED_MODULE_1__.Rect({
                    left: centerX - 50,
                    top: centerY - 30,
                    width: 100,
                    height: 60,
                    fill: createGradient(100, 60),
                    ...commonProps,
                });
                break;
            case 'circle':
                shape = new fabric__WEBPACK_IMPORTED_MODULE_1__.Circle({
                    left: centerX - 40,
                    top: centerY - 40,
                    radius: 40,
                    fill: createGradient(80, 80),
                    ...commonProps,
                });
                break;
            case 'triangle':
                shape = new fabric__WEBPACK_IMPORTED_MODULE_1__.Triangle({
                    left: centerX - 40,
                    top: centerY - 40,
                    width: 80,
                    height: 80,
                    fill: createGradient(80, 80),
                    ...commonProps,
                });
                break;
            case 'polygon':
                shape = new fabric__WEBPACK_IMPORTED_MODULE_1__.Polygon([
                    { x: 0, y: -50 },
                    { x: 50, y: -15 },
                    { x: 30, y: 40 },
                    { x: -30, y: 40 },
                    { x: -50, y: -15 }
                ], {
                    left: centerX - 50,
                    top: centerY - 50,
                    fill: createGradient(100, 100),
                    ...commonProps,
                });
                break;
            case 'line':
                shape = new fabric__WEBPACK_IMPORTED_MODULE_1__.Line([centerX - 50, centerY, centerX + 50, centerY], {
                    ...commonProps,
                });
                break;
            case 'text':
                shape = new fabric__WEBPACK_IMPORTED_MODULE_1__.IText('Text', {
                    left: centerX - 30,
                    top: centerY - 15,
                    fill: fillColor,
                    fontSize: 24,
                    fontFamily: 'Arial',
                });
                break;
        }
        if (shape) {
            fabricCanvas.add(shape);
            fabricCanvas.setActiveObject(shape);
            fabricCanvas.renderAll();
        }
    };
    // 删除选中对象
    const deleteSelected = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        if (!fabricCanvas)
            return;
        const active = fabricCanvas.getActiveObjects();
        if (active.length > 0) {
            active.forEach((obj) => fabricCanvas.remove(obj));
            fabricCanvas.discardActiveObject();
            fabricCanvas.renderAll();
        }
    }, [fabricCanvas]);
    // 历史记录
    const saveHistory = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        if (!fabricCanvas)
            return;
        const json = JSON.stringify(fabricCanvas.toJSON());
        setHistory(prev => {
            const newHistory = prev.slice(0, historyStep + 1);
            newHistory.push(json);
            return newHistory.slice(-50); // 最多保存50步
        });
        setHistoryStep(prev => Math.min(prev + 1, 49));
    }, [fabricCanvas, historyStep]);
    // 撤销
    const undo = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        if (historyStep > 0 && fabricCanvas) {
            const newStep = historyStep - 1;
            fabricCanvas.loadFromJSON(history[newStep]).then(() => {
                fabricCanvas.renderAll();
                setHistoryStep(newStep);
            });
        }
    }, [fabricCanvas, history, historyStep]);
    // 重做
    const redo = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        if (historyStep < history.length - 1 && fabricCanvas) {
            const newStep = historyStep + 1;
            fabricCanvas.loadFromJSON(history[newStep]).then(() => {
                fabricCanvas.renderAll();
                setHistoryStep(newStep);
            });
        }
    }, [fabricCanvas, history, historyStep]);
    // 复制
    const copySelected = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        if (!fabricCanvas)
            return;
        const active = fabricCanvas.getActiveObject();
        if (active) {
            active.clone().then((cloned) => {
                window._clipboard = cloned;
            });
        }
    }, [fabricCanvas]);
    // 粘贴
    const pasteSelected = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        if (!fabricCanvas)
            return;
        const clipboard = window._clipboard;
        if (clipboard) {
            clipboard.clone().then((cloned) => {
                cloned.set({
                    left: cloned.left + 10,
                    top: cloned.top + 10,
                });
                fabricCanvas.add(cloned);
                fabricCanvas.setActiveObject(cloned);
                fabricCanvas.renderAll();
            });
        }
    }, [fabricCanvas]);
    // 复制
    const duplicateSelected = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        copySelected();
        setTimeout(() => pasteSelected(), 50);
    }, [copySelected, pasteSelected]);
    // 组合
    const groupSelected = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        if (!fabricCanvas)
            return;
        const active = fabricCanvas.getActiveObjects();
        if (active.length > 1) {
            const group = new fabric__WEBPACK_IMPORTED_MODULE_1__.Group(active);
            fabricCanvas.remove(...active);
            fabricCanvas.add(group);
            fabricCanvas.setActiveObject(group);
            fabricCanvas.renderAll();
        }
    }, [fabricCanvas]);
    // 取消组合
    const ungroupSelected = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        if (!fabricCanvas)
            return;
        const active = fabricCanvas.getActiveObject();
        if (active && active.type === 'group') {
            const items = active._objects;
            active._restoreObjectsState();
            fabricCanvas.remove(active);
            items.forEach((item) => fabricCanvas.add(item));
            fabricCanvas.renderAll();
        }
    }, [fabricCanvas]);
    // 对齐
    const alignObjects = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)((alignment) => {
        if (!fabricCanvas)
            return;
        const active = fabricCanvas.getActiveObjects();
        if (active.length === 0)
            return;
        const bounds = {
            left: Math.min(...active.map((o) => o.left)),
            right: Math.max(...active.map((o) => o.left + o.width * o.scaleX)),
            top: Math.min(...active.map((o) => o.top)),
            bottom: Math.max(...active.map((o) => o.top + o.height * o.scaleY)),
        };
        active.forEach((obj) => {
            switch (alignment) {
                case 'left':
                    obj.set({ left: bounds.left });
                    break;
                case 'center':
                    obj.set({ left: bounds.left + (bounds.right - bounds.left) / 2 - (obj.width * obj.scaleX) / 2 });
                    break;
                case 'right':
                    obj.set({ left: bounds.right - obj.width * obj.scaleX });
                    break;
                case 'top':
                    obj.set({ top: bounds.top });
                    break;
                case 'middle':
                    obj.set({ top: bounds.top + (bounds.bottom - bounds.top) / 2 - (obj.height * obj.scaleY) / 2 });
                    break;
                case 'bottom':
                    obj.set({ top: bounds.bottom - obj.height * obj.scaleY });
                    break;
            }
            obj.setCoords();
        });
        fabricCanvas.renderAll();
    }, [fabricCanvas]);
    // 图层操作
    const bringToFront = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        if (!fabricCanvas)
            return;
        const active = fabricCanvas.getActiveObject();
        if (active) {
            fabricCanvas.bringToFront(active);
            fabricCanvas.renderAll();
        }
    }, [fabricCanvas]);
    const sendToBack = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        if (!fabricCanvas)
            return;
        const active = fabricCanvas.getActiveObject();
        if (active) {
            fabricCanvas.sendToBack(active);
            fabricCanvas.renderAll();
        }
    }, [fabricCanvas]);
    const bringForward = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        if (!fabricCanvas)
            return;
        const active = fabricCanvas.getActiveObject();
        if (active) {
            fabricCanvas.bringForward(active);
            fabricCanvas.renderAll();
        }
    }, [fabricCanvas]);
    const sendBackward = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        if (!fabricCanvas)
            return;
        const active = fabricCanvas.getActiveObject();
        if (active) {
            fabricCanvas.sendBackward(active);
            fabricCanvas.renderAll();
        }
    }, [fabricCanvas]);
    // 导入图片
    const importImage = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.onchange = (e) => {
            const file = e.target.files?.[0];
            if (file && fabricCanvas) {
                const reader = new FileReader();
                reader.onload = (ev) => {
                    const imgUrl = ev.target?.result;
                    fabric__WEBPACK_IMPORTED_MODULE_1__.FabricImage.fromURL(imgUrl).then((img) => {
                        img.scaleToWidth(200);
                        fabricCanvas.add(img);
                        fabricCanvas.renderAll();
                    });
                };
                reader.readAsDataURL(file);
            }
        };
        input.click();
    }, [fabricCanvas]);
    // 拖动逻辑
    const handleMouseDown = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)((e) => {
        if (e.target.classList.contains('modal-header')) {
            setIsDragging(true);
            setDragOffset({
                x: e.clientX - position.x,
                y: e.clientY - position.y,
            });
        }
    }, [position]);
    const handleMouseMove = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)((e) => {
        if (isDragging) {
            setPosition({
                x: e.clientX - dragOffset.x,
                y: e.clientY - dragOffset.y,
            });
        }
        if (isResizing) {
            setSize({
                width: Math.max(500, e.clientX - position.x),
                height: Math.max(400, e.clientY - position.y),
            });
        }
    }, [isDragging, isResizing, dragOffset, position]);
    const handleMouseUp = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        setIsDragging(false);
        setIsResizing(false);
    }, []);
    (0,react__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
        if (isDragging || isResizing) {
            document.addEventListener('mousemove', handleMouseMove);
            document.addEventListener('mouseup', handleMouseUp);
            return () => {
                document.removeEventListener('mousemove', handleMouseMove);
                document.removeEventListener('mouseup', handleMouseUp);
            };
        }
        return undefined;
    }, [isDragging, isResizing, handleMouseMove, handleMouseUp]);
    // 从 Fabric.js 获取 SVG
    const getSvgFromDesigner = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        if (fabricCanvas) {
            return fabricCanvas.toSVG();
        }
        return svgContent;
    }, [fabricCanvas, svgContent]);
    // 保存
    const handleSave = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        let content = svgContent;
        if (mode === 'designer') {
            content = getSvgFromDesigner();
        }
        onSave(content);
        onClose();
    }, [mode, svgContent, getSvgFromDesigner, onSave, onClose]);
    // 从文件导入
    const handleImportFile = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.svg';
        input.onchange = (e) => {
            const file = e.target.files?.[0];
            if (file) {
                const reader = new FileReader();
                reader.onload = (ev) => {
                    const content = ev.target?.result;
                    setSvgContent(content);
                    // 如果在设计器模式，也加载到 canvas
                    if (mode === 'designer' && fabricCanvas) {
                        fabricCanvas.clear();
                        fabric__WEBPACK_IMPORTED_MODULE_1__.loadSVGFromString(content).then((result) => {
                            const objects = result.objects.filter((o) => o !== null);
                            if (objects.length > 0) {
                                const group = fabric__WEBPACK_IMPORTED_MODULE_1__.util.groupSVGElements(objects, result.options);
                                fabricCanvas.add(group);
                                fabricCanvas.renderAll();
                            }
                        });
                    }
                };
                reader.readAsText(file);
            }
        };
        input.click();
    }, [mode, fabricCanvas]);
    // 切换模式时同步内容
    const handleModeChange = (0,react__WEBPACK_IMPORTED_MODULE_0__.useCallback)((newMode) => {
        if (mode === 'designer' && newMode === 'text') {
            const content = getSvgFromDesigner();
            setSvgContent(content);
        }
        else if (mode === 'text' && newMode === 'designer' && fabricCanvas) {
            // 从文本加载到 canvas
            fabricCanvas.clear();
            if (svgContent) {
                fabric__WEBPACK_IMPORTED_MODULE_1__.loadSVGFromString(svgContent).then((result) => {
                    const objects = result.objects.filter((o) => o !== null);
                    if (objects.length > 0) {
                        const group = fabric__WEBPACK_IMPORTED_MODULE_1__.util.groupSVGElements(objects, result.options);
                        fabricCanvas.add(group);
                        fabricCanvas.renderAll();
                    }
                });
            }
        }
        setMode(newMode);
    }, [mode, svgContent, fabricCanvas, getSvgFromDesigner]);
    if (!isOpen)
        return null;
    return (react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "canvas-editor-overlay" },
        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { ref: modalRef, className: "canvas-editor-modal", style: {
                left: position.x,
                top: position.y,
                width: size.width,
                height: size.height,
            } },
            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "modal-header", onMouseDown: handleMouseDown },
                react__WEBPACK_IMPORTED_MODULE_0___default().createElement("span", { className: "modal-title" }, (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('canvasEditor.title')),
                react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "modal-close", onClick: onClose }, "\u00D7")),
            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "modal-tabs" },
                react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: `tab-btn ${mode === 'text' ? 'active' : ''}`, onClick: () => handleModeChange('text') }, (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('canvasEditor.textMode')),
                react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: `tab-btn ${mode === 'designer' ? 'active' : ''}`, onClick: () => handleModeChange('designer') }, (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('canvasEditor.designerMode'))),
            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "modal-content" }, mode === 'text' ? (react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "text-editor" },
                react__WEBPACK_IMPORTED_MODULE_0___default().createElement("textarea", { ref: textareaRef, className: "svg-textarea", value: svgContent, onChange: (e) => setSvgContent(e.target.value), placeholder: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('canvasEditor.placeholder'), spellCheck: false }),
                react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "svg-preview" },
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "preview-label" }, (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('canvasEditor.preview')),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "preview-content", dangerouslySetInnerHTML: { __html: svgContent } })))) : (react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "designer-editor" },
                react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "designer-toolbar" },
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-group" },
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: `tool-btn ${currentTool === 'select' ? 'active' : ''}`, onClick: () => setCurrentTool('select'), title: `${(0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Select')} (V)` }, "\u2196"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: `tool-btn ${currentTool === 'path' ? 'active' : ''}`, onClick: () => setCurrentTool('path'), title: `${(0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Pen')} (P)` }, "\u270E")),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-separator" }),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-group" },
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: () => addShape('rect'), title: `${(0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Rectangle')} (R)` }, "\u25A2"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: () => addShape('circle'), title: `${(0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Circle')} (C)` }, "\u25CB"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: () => addShape('triangle'), title: `${(0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Triangle')} (T)` }, "\u25B3"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: () => addShape('polygon'), title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Polygon') }, "\u2B1F"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: () => addShape('line'), title: `${(0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Line')} (L)` }, "\u2571"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: () => addShape('text'), title: `${(0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Text')} (T)` }, "T")),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-separator" }),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-group" },
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("label", { className: "color-picker", title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Stroke Color') },
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("span", null, "\u8FB9"),
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("input", { type: "color", value: strokeColor, onChange: (e) => setStrokeColor(e.target.value) })),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("label", { className: "color-picker", title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Fill Color') },
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("span", null, "\u586B"),
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("input", { type: "color", value: fillColor, onChange: (e) => setFillColor(e.target.value) })),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("label", { className: "stroke-width", title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Line Width') },
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("span", null, "\u5BBD"),
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement(_NumberInput__WEBPACK_IMPORTED_MODULE_3__.NumberInput, { min: 1, max: 20, integer: true, emptyValue: 1, value: strokeWidth, onChange: (v) => setStrokeWidth(v) })),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("label", { className: "stroke-width", title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Opacity') },
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("span", null, "\u900F"),
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement(_NumberInput__WEBPACK_IMPORTED_MODULE_3__.NumberInput, { min: 0, max: 1, emptyValue: 1, value: opacity, onChange: (v) => setOpacity(v) }))),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-separator" }),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-group" },
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("select", { value: gradientType, onChange: (e) => setGradientType(e.target.value), title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Gradient Type') },
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("option", { value: "none" }, (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Solid Color')),
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("option", { value: "linear" }, (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Linear Gradient')),
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("option", { value: "radial" }, (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Radial Gradient'))),
                        gradientType !== 'none' && (react__WEBPACK_IMPORTED_MODULE_0___default().createElement((react__WEBPACK_IMPORTED_MODULE_0___default().Fragment), null,
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("input", { type: "color", value: gradientColor1, onChange: (e) => setGradientColor1(e.target.value), title: `${(0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Gradient Type')} 1` }),
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("input", { type: "color", value: gradientColor2, onChange: (e) => setGradientColor2(e.target.value), title: `${(0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Gradient Type')} 2` })))),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-separator" }),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-group" },
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("select", { value: strokeLineCap, onChange: (e) => setStrokeLineCap(e.target.value), title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Line Cap Style') },
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("option", { value: "butt" }, (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Butt')),
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("option", { value: "round" }, (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Round')),
                            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("option", { value: "square" }, (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Square'))),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: () => setStrokeDashArray([]), title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Solid Line') }, "\u2501"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: () => setStrokeDashArray([5, 5]), title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Dashed Line') }, "\u2504"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: () => setStrokeDashArray([1, 3]), title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Dotted Line') }, "\u2508")),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-separator" }),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-group" },
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: undo, disabled: historyStep <= 0, title: `${(0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Undo')} (Ctrl+Z)` }, "\u21B6"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: redo, disabled: historyStep >= history.length - 1, title: `${(0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Redo')} (Ctrl+Y)` }, "\u21B7"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: copySelected, title: `${(0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Copy')} (Ctrl+C)` }, "\uD83D\uDCCB"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: pasteSelected, title: `${(0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Paste')} (Ctrl+V)` }, "\uD83D\uDCC4"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: duplicateSelected, title: `${(0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Duplicate')} (Ctrl+D)` }, "\u2398"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: deleteSelected, title: `${(0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Delete')} (Del)` }, "\uD83D\uDDD1")),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-separator" }),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-group" },
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: () => alignObjects('left'), title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Align Left') }, "\u2AF7"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: () => alignObjects('center'), title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Align Center') }, "\u2AFC"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: () => alignObjects('right'), title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Align Right') }, "\u2AF8"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: () => alignObjects('top'), title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Align Top') }, "\u2AF4"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: () => alignObjects('middle'), title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Vertical Center') }, "\u2AFD"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: () => alignObjects('bottom'), title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Bottom Align') }, "\u2AF5")),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-separator" }),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-group" },
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: bringToFront, title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Bring to Front') }, "\u2912"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: bringForward, title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Bring Forward') }, "\u2191"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: sendBackward, title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Send Backward') }, "\u2193"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: sendToBack, title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Send to Back') }, "\u2913")),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-separator" }),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-group" },
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: groupSelected, title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Group (Ctrl+G)') }, "\u229E"),
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: ungroupSelected, title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Ungroup (Ctrl+Shift+G)') }, "\u229F")),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-separator" }),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "toolbar-group" },
                        react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "tool-btn", onClick: importImage, title: (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('Import Image') }, "\uD83D\uDDBC"))),
                react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "fabric-container" },
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("canvas", { ref: fabricCanvasRef }))))),
            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "modal-footer" },
                react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "btn-import", onClick: handleImportFile }, (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('canvasEditor.importFile')),
                react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "footer-right" },
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "btn-cancel", onClick: onClose }, (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('common.cancel')),
                    react__WEBPACK_IMPORTED_MODULE_0___default().createElement("button", { className: "btn-save", onClick: handleSave }, (0,_i18n__WEBPACK_IMPORTED_MODULE_2__.t)('common.confirm')))),
            react__WEBPACK_IMPORTED_MODULE_0___default().createElement("div", { className: "resize-handle", onMouseDown: () => setIsResizing(true) }))));
};


/***/ }),

/***/ 15989:
/*!******************************************************!*\
  !*** ./src/webview/components/CanvasEditorModal.css ***!
  \******************************************************/
/***/ ((__unused_webpack_module, __webpack_exports__, __webpack_require__) => {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   "default": () => (__WEBPACK_DEFAULT_EXPORT__)
/* harmony export */ });
/* harmony import */ var _node_modules_style_loader_dist_runtime_injectStylesIntoStyleTag_js__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! !../../../node_modules/style-loader/dist/runtime/injectStylesIntoStyleTag.js */ 85072);
/* harmony import */ var _node_modules_style_loader_dist_runtime_injectStylesIntoStyleTag_js__WEBPACK_IMPORTED_MODULE_0___default = /*#__PURE__*/__webpack_require__.n(_node_modules_style_loader_dist_runtime_injectStylesIntoStyleTag_js__WEBPACK_IMPORTED_MODULE_0__);
/* harmony import */ var _node_modules_style_loader_dist_runtime_styleDomAPI_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! !../../../node_modules/style-loader/dist/runtime/styleDomAPI.js */ 97825);
/* harmony import */ var _node_modules_style_loader_dist_runtime_styleDomAPI_js__WEBPACK_IMPORTED_MODULE_1___default = /*#__PURE__*/__webpack_require__.n(_node_modules_style_loader_dist_runtime_styleDomAPI_js__WEBPACK_IMPORTED_MODULE_1__);
/* harmony import */ var _node_modules_style_loader_dist_runtime_insertBySelector_js__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! !../../../node_modules/style-loader/dist/runtime/insertBySelector.js */ 77659);
/* harmony import */ var _node_modules_style_loader_dist_runtime_insertBySelector_js__WEBPACK_IMPORTED_MODULE_2___default = /*#__PURE__*/__webpack_require__.n(_node_modules_style_loader_dist_runtime_insertBySelector_js__WEBPACK_IMPORTED_MODULE_2__);
/* harmony import */ var _node_modules_style_loader_dist_runtime_setAttributesWithoutAttributes_js__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! !../../../node_modules/style-loader/dist/runtime/setAttributesWithoutAttributes.js */ 55056);
/* harmony import */ var _node_modules_style_loader_dist_runtime_setAttributesWithoutAttributes_js__WEBPACK_IMPORTED_MODULE_3___default = /*#__PURE__*/__webpack_require__.n(_node_modules_style_loader_dist_runtime_setAttributesWithoutAttributes_js__WEBPACK_IMPORTED_MODULE_3__);
/* harmony import */ var _node_modules_style_loader_dist_runtime_insertStyleElement_js__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(/*! !../../../node_modules/style-loader/dist/runtime/insertStyleElement.js */ 10540);
/* harmony import */ var _node_modules_style_loader_dist_runtime_insertStyleElement_js__WEBPACK_IMPORTED_MODULE_4___default = /*#__PURE__*/__webpack_require__.n(_node_modules_style_loader_dist_runtime_insertStyleElement_js__WEBPACK_IMPORTED_MODULE_4__);
/* harmony import */ var _node_modules_style_loader_dist_runtime_styleTagTransform_js__WEBPACK_IMPORTED_MODULE_5__ = __webpack_require__(/*! !../../../node_modules/style-loader/dist/runtime/styleTagTransform.js */ 41113);
/* harmony import */ var _node_modules_style_loader_dist_runtime_styleTagTransform_js__WEBPACK_IMPORTED_MODULE_5___default = /*#__PURE__*/__webpack_require__.n(_node_modules_style_loader_dist_runtime_styleTagTransform_js__WEBPACK_IMPORTED_MODULE_5__);
/* harmony import */ var _node_modules_css_loader_dist_cjs_js_CanvasEditorModal_css__WEBPACK_IMPORTED_MODULE_6__ = __webpack_require__(/*! !!../../../node_modules/css-loader/dist/cjs.js!./CanvasEditorModal.css */ 84);

      
      
      
      
      
      
      
      
      

var options = {};

options.styleTagTransform = (_node_modules_style_loader_dist_runtime_styleTagTransform_js__WEBPACK_IMPORTED_MODULE_5___default());
options.setAttributes = (_node_modules_style_loader_dist_runtime_setAttributesWithoutAttributes_js__WEBPACK_IMPORTED_MODULE_3___default());
options.insert = _node_modules_style_loader_dist_runtime_insertBySelector_js__WEBPACK_IMPORTED_MODULE_2___default().bind(null, "head");
options.domAPI = (_node_modules_style_loader_dist_runtime_styleDomAPI_js__WEBPACK_IMPORTED_MODULE_1___default());
options.insertStyleElement = (_node_modules_style_loader_dist_runtime_insertStyleElement_js__WEBPACK_IMPORTED_MODULE_4___default());

var update = _node_modules_style_loader_dist_runtime_injectStylesIntoStyleTag_js__WEBPACK_IMPORTED_MODULE_0___default()(_node_modules_css_loader_dist_cjs_js_CanvasEditorModal_css__WEBPACK_IMPORTED_MODULE_6__["default"], options);




       /* harmony default export */ const __WEBPACK_DEFAULT_EXPORT__ = (_node_modules_css_loader_dist_cjs_js_CanvasEditorModal_css__WEBPACK_IMPORTED_MODULE_6__["default"] && _node_modules_css_loader_dist_cjs_js_CanvasEditorModal_css__WEBPACK_IMPORTED_MODULE_6__["default"].locals ? _node_modules_css_loader_dist_cjs_js_CanvasEditorModal_css__WEBPACK_IMPORTED_MODULE_6__["default"].locals : undefined);


/***/ })

}]);
//# sourceMappingURL=src_webview_components_CanvasEditorModal_tsx.chunk.js.map