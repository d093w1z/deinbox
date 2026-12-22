import { parseSearchQuery } from './search-query';

const tokens = (q: string) => q.trim().split(/\s+/).filter(Boolean);

// A token is a filter ("chip") when the parser takes it as an operator
// rather than leaving it as plain words.
const isOperator = (token: string) =>
    token.includes(':') && parseSearchQuery(token).freeText === '';

export const operatorTokens = (q: string) => tokens(q).filter(isOperator);

export const hasToken = (q: string, token: string) => tokens(q).includes(token);

export const removeToken = (q: string, token: string) =>
    tokens(q)
        .filter((t) => t !== token)
        .join(' ');

export const toggleToken = (q: string, token: string) =>
    hasToken(q, token)
        ? removeToken(q, token)
        : [...tokens(q), token].join(' ');
