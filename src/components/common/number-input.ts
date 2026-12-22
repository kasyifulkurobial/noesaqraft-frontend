/** What a pasted or dropped text means as a number: "1.500,50" and "1,500.50" are both 1500.5, "1.500.000" is 1500000; letters are dropped */
export function readPastedNumber(pasted: string): string {
  const s = pasted.replace(/[^\d.,-]/g, '');
  const dot = s.lastIndexOf('.');
  const comma = s.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) {
    const decimal = dot > comma ? '.' : ',';
    return s.split(decimal === '.' ? ',' : '.').join('').replace(decimal, '.');
  }
  return (s.match(/[.,]/g)?.length ?? 0) > 1 ? s.replace(/[.,]/g, '') : s;
}
