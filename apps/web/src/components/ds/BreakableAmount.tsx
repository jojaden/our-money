import { Fragment } from "react";
import { num } from "@/lib/format";
import { amountGroups } from "./logic";

/**
 * 좁은 칸의 큰 금액이 카드 밖으로 넘치지 않게 쉼표 뒤에서만 줄을 바꾼다.
 * 부호는 첫 묶음에, 단위(unit)는 마지막 묶음에 붙여 둘이 홀로 떨어지지 않는다.
 */
export function BreakableAmount({ value, sign = "", unit }: { value: number; sign?: string; unit?: React.ReactNode }) {
  const groups = amountGroups(num(Math.abs(value)));
  const last = groups.length - 1;
  return (
    <>
      {groups.map((g, i) => {
        const text = (i === 0 ? sign : "") + g;
        return i < last ? (
          <Fragment key={i}>
            {text},<wbr />
          </Fragment>
        ) : (
          <span className="nb" key={i}>
            {text}
            {unit}
          </span>
        );
      })}
    </>
  );
}
