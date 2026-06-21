import { Response } from 'express';

export type ApiResponse<T = unknown> = {
  status: 'success' | 'error';
  message: string;
  data: T | null;
};

export const ok = <T>(res: Response, message: string, data: T): Response => {
  const body: ApiResponse<T> = { status: 'success', message, data };
  return res.status(200).json(body);
};

export const created = <T>(res: Response, message: string, data: T): Response => {
  const body: ApiResponse<T> = { status: 'success', message, data };
  return res.status(201).json(body);
};

export const fail = (
  res: Response,
  statusCode: number,
  message: string,
  data: unknown = null,
): Response => {
  const body: ApiResponse = { status: 'error', message, data };
  return res.status(statusCode).json(body);
};
