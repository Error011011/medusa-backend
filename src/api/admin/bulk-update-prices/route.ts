import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { updateProductVariantsWorkflow } from "@medusajs/medusa/core-flows"

type OperationType = "multiply" | "divide" | "add" | "subtract"

type BulkPriceBody = {
  operation: OperationType
  value: number
  currency_code: string // "all" или конкретный код ("rub", "usd" и т.д.)
  sales_channel_id?: string // "all" или ID конкретного Sales Channel
  round_to?: number
}

export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  const {
    operation,
    value,
    currency_code = "all",
    sales_channel_id,
    round_to = 1,
  } = req.body as BulkPriceBody

  const allowedOperations: OperationType[] = [
    "multiply",
    "divide",
    "add",
    "subtract",
  ]

  if (
    !allowedOperations.includes(operation) ||
    typeof value !== "number" ||
    Number.isNaN(value)
  ) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Укажите корректную операцию и числовое значение"
    )
  }

  if (operation === "divide" && value === 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Деление на ноль невозможно"
    )
  }

  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  // 1. Фильтруем товары по Sales Channel, если выбран конкретный канал
  const filters: Record<string, any> = {}
  if (sales_channel_id && sales_channel_id !== "all") {
    filters.sales_channels = { id: sales_channel_id }
  }

  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "variants.id", "variants.prices.*"],
    filters,
  })

  const targetCurrency = currency_code.toLowerCase()
  const isAllCurrencies = targetCurrency === "all"
  const variantsToUpdate: { id: string; prices: any[] }[] = []

  // 2. Пересчитываем цены
  for (const product of products as any[]) {
    for (const variant of (product.variants || []) as any[]) {
      if (!variant.prices || variant.prices.length === 0) continue

      let hasUpdatedPrice = false

      const updatedPrices = variant.prices.map((price: any) => {
        const matchesCurrency =
          isAllCurrencies ||
          price.currency_code?.toLowerCase() === targetCurrency

        // Обновляем только базовые цены (не привязанные к Price List)
        if (matchesCurrency && !price.price_list_id) {
          hasUpdatedPrice = true
          let newAmount = Number(price.amount)

          switch (operation) {
            case "multiply":
              newAmount = newAmount * value
              break
            case "divide":
              newAmount = newAmount / value
              break
            case "add":
              newAmount = newAmount + value
              break
            case "subtract":
              newAmount = newAmount - value
              break
          }

          if (round_to > 0) {
            newAmount = Math.round(newAmount / round_to) * round_to
          } else {
            newAmount = Math.round(newAmount * 100) / 100
          }

          newAmount = Math.max(0, newAmount)

          return {
            id: price.id,
            currency_code: price.currency_code,
            amount: newAmount,
            min_quantity: price.min_quantity,
            max_quantity: price.max_quantity,
          }
        }

        // Остальные цены возвращаем в исходном виде
        return {
          id: price.id,
          currency_code: price.currency_code,
          amount: price.amount,
          min_quantity: price.min_quantity,
          max_quantity: price.max_quantity,
        }
      })

      if (hasUpdatedPrice) {
        variantsToUpdate.push({
          id: variant.id,
          prices: updatedPrices,
        })
      }
    }
  }

  if (variantsToUpdate.length === 0) {
    return res.status(200).json({
      updated_count: 0,
      message: "Подходящие товары с ценами в выбранной валюте не найдены",
    })
  }

  // 3. Обновляем батчами по 100 вариантов
  const batchSize = 100
  for (let i = 0; i < variantsToUpdate.length; i += batchSize) {
    const batch = variantsToUpdate.slice(i, i + batchSize)
    await updateProductVariantsWorkflow(req.scope).run({
      input: {
        product_variants: batch,
      },
    })
  }

  return res.status(200).json({
    updated_count: variantsToUpdate.length,
    message: `Успешно обновлено цен у вариантов: ${variantsToUpdate.length}`,
  })
}
