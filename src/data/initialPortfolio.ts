import { PortfolioDocumentState } from '../types/portfolio';
import snapshot from './preview-project/01-项目数据/portfolioSnapshot.json';

export const INITIAL_PORTFOLIO_STATE = {
  ...snapshot,
  crops: {},
  slotImageMetadata: {},
} as unknown as PortfolioDocumentState;
