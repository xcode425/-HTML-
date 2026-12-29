import { PortfolioDocumentState } from '../types/portfolio';
import snapshot from '../../../个人zine/01-项目数据/project.json';

export const INITIAL_PORTFOLIO_STATE = snapshot as unknown as PortfolioDocumentState;
