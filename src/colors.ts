export const COLORS = ['#2a9d8f', '#7c63d0', '#e8834d', '#d9577a', '#2f86ce', '#8c9a3c', '#d64541', '#e0a92e'];
export const colorAt = (index: number) => COLORS[index % COLORS.length]!;
