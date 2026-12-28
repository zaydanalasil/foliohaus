import { Router, type Request, type Response, type NextFunction } from 'express';
import { getDb } from '../db/index.js';
import { ApiError, ok } from '../lib.js';
import { requireAuth } from '../middleware/auth.js';
import { checkoutSchema, promoValidateSchema } from '../schemas.js';
import { validatePromo } from '../services/promo.js';
import { cancelOrder, checkout, orderDetail } from '../services/orders.js';

const router = Router();

router.post('/promos/validate', (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = promoValidateSchema.parse(req.body);
    ok(res, validatePromo(body.code, body.subtotalCents));
  } catch (err) { next(err); }
});

router.post('/orders', requireAuth, (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = checkoutSchema.parse(req.body);
    const order = checkout(req.auth!.id, body);
    ok(res, order, 201);
  } catch (err) { next(err); }
});

router.get('/orders/mine', requireAuth, (req: Request, res: Response, next: NextFunction) => {
  try {
    const db = getDb();
    const rows = db.prepare('SELECT order_number FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC')
      .all(req.auth!.id) as { order_number: string }[];
    ok(res, rows.map((r) => orderDetail(r.order_number)).filter(Boolean));
  } catch (err) { next(err); }
});

function loadOwnedOrder(req: Request, orderNumber: string) {
  const order = orderDetail(orderNumber);
  if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  if (order.userId !== req.auth!.id && req.auth!.role !== 'admin') {
    throw new ApiError(403, 'FORBIDDEN', 'You can only access your own orders.');
  }
  return order;
}

router.get('/orders/:orderNumber', requireAuth, (req: Request, res: Response, next: NextFunction) => {
  try {
    ok(res, loadOwnedOrder(req, req.params.orderNumber));
  } catch (err) { next(err); }
});

router.post('/orders/:orderNumber/cancel', requireAuth, (req: Request, res: Response, next: NextFunction) => {
  try {
    loadOwnedOrder(req, req.params.orderNumber);
    cancelOrder(req.params.orderNumber);
    ok(res, orderDetail(req.params.orderNumber));
  } catch (err) { next(err); }
});

export default router;
