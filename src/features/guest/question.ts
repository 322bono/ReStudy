export function questionLabel({ number, text }: { number: number; text: string }) {
  const marker = /^\s*(?:(?:문제|Question|Q)\s*)?(\d{1,4})(?:\s*(?:[.．](?!\d)|\)|번)|\s|$)/i.exec(text);
  return marker && Number(marker[1]) === number ? text : number + ". " + text;
}
