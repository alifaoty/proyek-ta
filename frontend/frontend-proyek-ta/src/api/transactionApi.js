import axiosClient from './axiosClient';

export const createCashTransaction = (payload) =>
  axiosClient.post('/transactions', payload);

export const createQrisTransaction = (payload) =>
  axiosClient.post('/transactions/charge-qris', payload);

export const getTransactions = (params) =>
  axiosClient.get('/transactions', { params });

export const getTransactionById = (id) =>
  axiosClient.get(`/transactions/${id}`);

export const getTransactionStatus = (invoiceCode) =>
  axiosClient.get(`/transactions/${encodeURIComponent(invoiceCode)}/status`);

export const cancelDigitalTransaction = (invoiceCode) =>
  axiosClient.post(`/transactions/${encodeURIComponent(invoiceCode)}/cancel`);
