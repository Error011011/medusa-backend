import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  cancelOrdersStep,
  emitEventStep,
} from "@medusajs/medusa/core-flows"

type ForceCancelOrderInput = {
  order_id: string
}

export const forceCancelOrderWorkflow = createWorkflow(
  "force-cancel-order",
  (input: ForceCancelOrderInput) => {
    // Принудительно меняем статус заказа на canceled без проверок
    const canceledOrders = cancelOrdersStep({
      orderIds: [input.order_id],
    })

    // Опционально: отправляем стандартное событие отмены для подписчиков
    emitEventStep({
      eventName: "order.canceled",
      data: {
        id: input.order_id,
      },
    })

    return new WorkflowResponse(canceledOrders[0])
  }
)
