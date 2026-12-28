// Von tsconfig.json («jsxImportSource») für jede .tsx-Datei verwendet.
import * as runtime from "react/jsx-runtime";
import { translateProps } from "./translate-props";

export const Fragment = runtime.Fragment;
export const jsx: typeof runtime.jsx = (type, props, key) => runtime.jsx(type, translateProps(props), key);
export const jsxs: typeof runtime.jsxs = (type, props, key) => runtime.jsxs(type, translateProps(props), key);
export type { JSX } from "react/jsx-runtime";
