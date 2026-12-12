// 앱의 확장자 없는 상대 경로를 Node 내장 TypeScript 실행기에서도 읽는다.
import { registerHooks } from "node:module";
import { extname } from "node:path";

registerHooks({
  resolve(specifier, context, next) {
    return next(specifier.startsWith(".") && !extname(specifier) ? specifier + ".ts" : specifier, context);
  },
});
