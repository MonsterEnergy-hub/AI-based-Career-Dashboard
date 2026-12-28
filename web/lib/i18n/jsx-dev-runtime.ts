import * as runtime from "react/jsx-dev-runtime";
import { translateProps } from "./translate-props";

export const Fragment = runtime.Fragment;
export const jsxDEV: typeof runtime.jsxDEV = (type, props, ...rest) => runtime.jsxDEV(type, translateProps(props), ...rest);
export type { JSX } from "react/jsx-dev-runtime";
