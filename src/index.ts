import 'dotenv/config';
import app from './app';
import { logger } from './config/logger';

const PORT = process.env.PORT ?? 4000;

app.listen(PORT, () => {
  logger.info(`WILDE API running on port ${PORT} (${process.env.NODE_ENV})`);
});
