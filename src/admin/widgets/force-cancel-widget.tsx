import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { DetailWidgetProps, AdminOrder } from "@medusajs/framework/types"
import { Button, Container, Heading, Text, toast } from "@medusajs/ui"
import { useState } from "react"

const ForceCancelWidget = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const [loading, setLoading] = useState(false)

  // Если заказ уже отменен, скрываем виджет
  if (order.status === "canceled") {
    return null
  }

  const handleForceCancel = async () => {
    if (!window.confirm("Точно отменить заказ без возвратов и проверок?")) {
      return
    }

    setLoading(true)
    try {
      const response = await fetch(`/admin/orders/${order.id}/force-cancel`, {
        method: "POST",
        credentials: "include",
      })

      if (!response.ok) {
        throw new Error("Ошибка при отмене заказа")
      }

      toast.success("Заказ успешно отменен")
      window.location.reload()
    } catch (err) {
      toast.error("Не удалось отменить заказ")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Container className="flex items-center justify-between px-6 py-4">
      <div>
        <Heading level="h2">Быстрая отмена</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          Отменяет заказ сразу без возврата товаров и отгрузок
        </Text>
      </div>
      <Button
        variant="danger"
        size="small"
        isLoading={loading}
        onClick={handleForceCancel}
      >
        Отменить сразу
      </Button>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.side.before",
})

export default ForceCancelWidget
