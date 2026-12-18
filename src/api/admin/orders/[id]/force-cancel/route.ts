import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { forceCancelOrderWorkflow } from "../../../../../workflows/force-cancel-order"

export async function POST(
  req: MedusaRequest,
  res: MedusaResponse
) {
  const { id } = req.params

  const { result } = await forceCancelOrderWorkflow(req.scope).run({
    input: {
      order_id: id,
    },
  })

  res.status(200).json({ order: result })
}
