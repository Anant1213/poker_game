const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export const apiGet = async <T>(path: string): Promise<T> => {
  const response = await fetch(`${API_BASE}${path}`, {
    cache: "no-store"
  });
  if (!response.ok) {
    throw new Error(`API ${path} failed ${response.status}`);
  }
  return (await response.json()) as T;
};

export const apiBase = API_BASE;
