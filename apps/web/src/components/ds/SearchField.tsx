import type { ComponentProps } from "react";
import { Input } from "./Input";

export function SearchField({ value, onClear, ...props }: Omit<ComponentProps<typeof Input>, "type" | "clear"> & { value: string; onClear: () => void }) {
  return <Input {...props} value={value} className={`${props.className ?? "input"} search-input`} type="search" clear={{ label: "검색어 지우기", onClear }} />;
}
