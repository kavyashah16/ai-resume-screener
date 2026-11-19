import { RESUME_MAX_BYTES } from '@screener/shared';
import type { RequestHandler } from 'express';
import multer from 'multer';
import { BadRequestError, PayloadTooLargeError } from '../lib/errors.js';

const upload = multer({
  storage: multer.memoryStorage(),
  // Filenames from browsers are UTF-8.
  defParamCharset: 'utf8',
  limits: {
    fileSize: RESUME_MAX_BYTES,
    files: 1,
    fields: 5,
    fieldSize: 2 * 1024,
    parts: 7,
  },
});

/** Parses a multipart form with a single `resume` file; maps multer errors to API errors. */
export function resumeUpload(): RequestHandler {
  const handler = upload.single('resume');
  return (req, res, next) => {
    handler(req, res, (err: unknown) => {
      if (!err) {
        next();
        return;
      }
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          next(new PayloadTooLargeError('The resume must be 5 MB or smaller'));
          return;
        }
        next(new BadRequestError(`Invalid upload: ${err.message}`));
        return;
      }
      next(err);
    });
  };
}
