import type { ComponentProps, KeyboardEvent } from "react";
import { radioIndex } from "./logic";

export const radioTab = (on: boolean, i: number, any: boolean) => (on || (!any && i === 0) ? 0 : -1);

function radioKeys(event: KeyboardEvent<HTMLDivElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const group = event.currentTarget;
  const list = [...group.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)')]
    .filter((button) => button.closest('[role="radiogroup"]') === group);
  const index = radioIndex(event.key, list.indexOf(document.activeElement as HTMLButtonElement), list.length);
  if (index === null) return;
  event.preventDefault();
  list[index].focus();
  list[index].click();
}

export function RadioGroup(props: ComponentProps<"div">) {
  return <div {...props} role="radiogroup" onKeyDown={radioKeys} />;
}
