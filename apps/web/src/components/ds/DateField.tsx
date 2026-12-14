import type { ComponentProps } from "react";
import { Input } from "./Input";

export function DateField({ type = "date", ...props }: Omit<ComponentProps<typeof Input>, "type"> & { type?: "date" | "month" }) {
  return <Input {...props} type={type} />;
}
