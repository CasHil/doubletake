interface Item {
  name: string;
  euros: number;
}

export const items: Item[] = [
  { name: 'Pizza', euros: 36 },
  { name: 'Pasta', euros: 28 },
  { name: 'Drinks', euros: 16 },
];

export const total = items.reduce((sum, { euros }) => sum + euros, 0);
