import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import PDFDocument from "pdfkit"
import path from "path"
import fs from "fs"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const { id } = req.params
  const shouldGroupByCategory = req.query.groupByCategory !== "false"
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  // 1. Запрашиваем заказ со всеми нужными связями (категории, доставка, оплата, промокоды)
  const { data: orders } = await query.graph({
    entity: "order",
    fields: [
      "id",
      "display_id",
      "created_at",
      "email",
      "currency_code",
      "total",
      "subtotal",
      "discount_total",
      "metadata",
      "sales_channel_id",
      "items.*",
      "items.product.categories.*",
      "shipping_address.*",
      "shipping_methods.*",
      "payment_collections.payments.*",
      "promotions.*",
    ],
    filters: { id },
  })

  const order = orders[0]
  if (!order) {
    return res.status(404).json({ message: "Заказ не найден" })
  }

   let salesChannelName = "Не указан"
  if (order.sales_channel_id) {
    const { data: salesChannels } = await query.graph({
      entity: "sales_channel",
      fields: ["id", "name"],
      filters: { id: order.sales_channel_id },
    })
    if (salesChannels[0]?.name) {
      salesChannelName = salesChannels[0].name
    }
  }

  // Настройка PDF-документа
  const doc = new PDFDocument({ margin: 50, size: "A4" })
  const chunks: Buffer[] = []

  doc.on("data", (chunk) => chunks.push(chunk))
  doc.on("end", () => {
    const pdfBuffer = Buffer.concat(chunks)
    res.setHeader("Content-Type", "application/pdf")
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="order-${order.display_id}.pdf"`
    )
    res.send(pdfBuffer)
  })

  // Подключаем шрифт с поддержкой кириллицы
  const possibleFontPaths = [
    path.resolve(__dirname, "../../../../../assets/fonts/arial.ttf"),
    path.resolve(process.cwd(), "src/assets/fonts/arial.ttf"),
    path.resolve(process.cwd(), "apps/backend/src/assets/fonts/arial.ttf"),
    "C:/Windows/Fonts/arial.ttf",
  ]

  const fontPath = possibleFontPaths.find((p) => fs.existsSync(p))
  if (fontPath) {
    doc.font(fontPath)
  } else {
    console.warn("Шрифт arial.ttf не найден, кириллица не будет отображаться")
  }

  const currency = order.currency_code?.toUpperCase() || ""

  // --- 1. ДАННЫЕ ЗАКАЗА ---
   doc
    .fontSize(10)
    .fillColor("#4B5563")
    .text(`Канал продаж: ${salesChannelName}`, { align: "left" })
  doc.moveDown(0.2)

  doc
    .fillColor("#000000")
    .fontSize(18)
    .text(`Заказ № ${order.display_id}`, { align: "left" })
  doc.moveDown(0.5)
  doc.fontSize(10)

  doc.text(`Дата создания: ${new Date(order.created_at).toLocaleString("ru-RU")}`)
  doc.text(`Email: ${order.email || "Не указан"}`)

  if (order.shipping_address) {
    const addr = order.shipping_address
    doc.text(
      `Получатель: ${addr.first_name || ""} ${addr.last_name || ""}, тел: ${addr.phone || "-"}`
    )
    const fullAddress = [
      addr.postal_code,
      addr.city,
      addr.address_1,
      addr.address_2,
    ]
      .filter(Boolean)
      .join(", ")
    doc.text(`Адрес: ${fullAddress || "Не указан"}`)
  } else {
    doc.text("Получатель: Не указан")
    doc.text("Адрес: Не указан")
  }

  // Способ доставки
  const shippingNames =
    order.shipping_methods?.map((sm: any) => sm.name).filter(Boolean).join(", ") ||
    "Не указан"
  doc.text(`Способ доставки: ${shippingNames}`)

  // Способ оплаты
//   const payments =
//     order.payment_collections?.flatMap((pc: any) => pc.payments || []) || []
//   const paymentProviders =
//     payments.map((p: any) => p.provider_id).filter(Boolean).join(", ") ||
//     "Не указан"
//   doc.text(`Способ оплаты: ${paymentProviders}`)

  doc.moveDown(1.2)

  // --- 2. ГРУППИРОВКА ТОВАРОВ ПО КАТЕГОРИЯМ (ЕСЛИ ВКЛЮЧЕНА) ---
  const groupedItems: Record<string, any[]> = {}

  if (shouldGroupByCategory) {
    order.items?.forEach((item: any) => {
      const categories = item.product?.categories
      const categoryName =
        categories && categories.length > 0 ? categories[0].name : "Без категории"

      if (!groupedItems[categoryName]) {
        groupedItems[categoryName] = []
      }
      groupedItems[categoryName].push(item)
    })
  } else {
    groupedItems["__ALL__"] = order.items || []
  }

  // Настройки колонок (сумма = 495px, ровно по полям A4 при margin: 50)
  const tableLeft = 50
  const colWidths = {
    num: 30,     // №
    title: 185,  // Наименование
    sku: 80,     // Артикул
    qty: 50,     // Кол-во
    price: 75,   // Цена за единицу
    sum: 75,     // Итоговая сумма
  }
  const tableWidth = Object.values(colWidths).reduce((a, b) => a + b, 0)

  const drawTableHeader = (y: number) => {
    const headerHeight = 24
    doc
      .rect(tableLeft, y, tableWidth, headerHeight)
      .fillAndStroke("#F3F4F6", "#9CA3AF")

    doc.fillColor("#111827").fontSize(8.5)
    let x = tableLeft

    doc.text("№", x + 3, y + 7, { width: colWidths.num - 6, align: "center" })
    x += colWidths.num

    doc.text("Наименование", x + 5, y + 7, { width: colWidths.title - 10 })
    x += colWidths.title

    doc.text("Артикул", x + 5, y + 7, {
      width: colWidths.sku - 10,
      align: "left",
    })
    x += colWidths.sku

    doc.text("Кол-во", x + 3, y + 7, {
      width: colWidths.qty - 6,
      align: "center",
    })
    x += colWidths.qty

    doc.text(`Цена, ${currency}`, x + 4, y + 7, {
      width: colWidths.price - 8,
      align: "right",
    })
    x += colWidths.price

    doc.text(`Сумма, ${currency}`, x + 4, y + 7, {
      width: colWidths.sum - 8,
      align: "right",
    })

    // Вертикальные разделители в шапке
    let lineX = tableLeft
    for (const width of Object.values(colWidths).slice(0, -1)) {
      lineX += width
      doc
        .moveTo(lineX, y)
        .lineTo(lineX, y + headerHeight)
        .strokeColor("#9CA3AF")
        .stroke()
    }

    return y + headerHeight
  }
  let currentY = doc.y
  const categoryEntries = Object.entries(groupedItems)

  // Отрисовка таблиц
  categoryEntries.forEach(([categoryName, items]) => {
    // Проверяем, поместится ли заголовок категории + шапка таблицы + хотя бы 1 строка
    if (currentY + 75 > doc.page.height - 60) {
      doc.addPage()
      currentY = 50
    }

    // Название категории перед таблицей (только при включенной группировке)
    if (shouldGroupByCategory) {
      doc
        .fillColor("#111827")
        .fontSize(12)
        .text(categoryName, tableLeft, currentY)
      currentY = doc.y + 4
    }

    currentY = drawTableHeader(currentY)
    doc.fontSize(8.5).fillColor("#000000")

    items.forEach((item: any, index: number) => {
      const itemTitle = item.variant_title
        ? `${item.title} (${item.variant_title})`
        : item.title || "Товар"
      const sku = item.variant_sku || "-"
      const qty = item.quantity || 1
      const unitPrice = item.unit_price || 0
      const lineTotal = unitPrice * qty

      const titleHeight = doc.heightOfString(itemTitle, {
        width: colWidths.title - 10,
      })
      const skuHeight = doc.heightOfString(sku, {
        width: colWidths.sku - 10,
      })
      const rowHeight = Math.max(22, Math.max(titleHeight, skuHeight) + 10)

      // Перенос на новую страницу при нехватке места
      if (currentY + rowHeight > doc.page.height - 70) {
        doc.addPage()
        currentY = drawTableHeader(50)
        doc.fontSize(8.5).fillColor("#000000")
      }

      // Рамка строки
      doc
        .rect(tableLeft, currentY, tableWidth, rowHeight)
        .strokeColor("#D1D5DB")
        .stroke()

      // Вертикальные линии ячеек
      let lineX = tableLeft
      for (const width of Object.values(colWidths).slice(0, -1)) {
        lineX += width
        doc
          .moveTo(lineX, currentY)
          .lineTo(lineX, currentY + rowHeight)
          .strokeColor("#D1D5DB")
          .stroke()
      }

      // Текст ячеек
      let x = tableLeft
      const textY = currentY + 6

      doc.text(String(index + 1), x + 3, textY, {
        width: colWidths.num - 6,
        align: "center",
      })
      x += colWidths.num

      doc.text(itemTitle, x + 5, textY, {
        width: colWidths.title - 10,
      })
      x += colWidths.title

      doc.text(sku, x + 5, textY, {
        width: colWidths.sku - 10,
        align: "left",
      })
      x += colWidths.sku

      doc.text(`${qty}`, x + 3, textY, {
        width: colWidths.qty - 6,
        align: "center",
      })
      x += colWidths.qty

      doc.text(String(unitPrice), x + 4, textY, {
        width: colWidths.price - 8,
        align: "right",
      })
      x += colWidths.price

      doc.text(String(lineTotal), x + 4, textY, {
        width: colWidths.sum - 8,
        align: "right",
      })

      currentY += rowHeight
    })

    // Отступ перед следующей категорией или блоком итогов
    currentY += 14
    doc.y = currentY
  })

  // --- 3. БЛОК ПРОМОКОДА И ИТОГО ПОД ТАБЛИЦАМИ ---
  const promoCodes =
    order.promotions?.map((p: any) => p.code).filter(Boolean).join(", ") || ""
  const summaryBlockHeight = promoCodes ? 48 : 28

  if (currentY + summaryBlockHeight > doc.page.height - 60) {
    doc.addPage()
    currentY = 50
  }

  doc
    .rect(tableLeft, currentY, tableWidth, summaryBlockHeight)
    .fillAndStroke("#F9FAFB", "#9CA3AF")

  doc.fillColor("#111827")
  let summaryTextY = currentY + 7

  if (promoCodes) {
    const discountText = order.discount_total
      ? ` (скидка: ${order.discount_total} ${currency})`
      : ""
    doc
      .fontSize(9.5)
      .text(
        `Промокод: ${promoCodes}${discountText}`,
        tableLeft + 10,
        summaryTextY,
        {
          width: tableWidth - 20,
          align: "right",
        }
      )
    summaryTextY += 18
  }

  doc
    .fontSize(11)
    .text(`Итого: ${order.total} ${currency}`, tableLeft + 10, summaryTextY, {
      width: tableWidth - 20,
      align: "right",
    })

  currentY += summaryBlockHeight + 18
  doc.y = currentY
  doc.x = tableLeft
  doc.fillColor("#000000")

  // --- 4. КОММЕНТАРИЙ ЗАКАЗЧИКА И ЗАМЕТКА МЕНЕДЖЕРА ---
  const customerNote = order.metadata?.customer_note
    ? String(order.metadata.customer_note).trim()
    : ""
  const managerNote = order.metadata?.admin_note
    ? String(order.metadata.admin_note).trim()
    : ""

  // Комментарий заказчика
  if (doc.y + 45 > doc.page.height - 50) doc.addPage()
  doc.fontSize(10.5).text("Комментарий заказчика:", tableLeft)
  doc.moveDown(0.2)
  doc.fontSize(9.5).text(customerNote || " ", tableLeft, doc.y, {
    width: tableWidth,
  })
  doc.moveDown(0.8)

  // Заметка менеджера
  if (doc.y + 45 > doc.page.height - 50) doc.addPage()
  doc.fontSize(10.5).text("Заметка менеджера:", tableLeft)
  doc.moveDown(0.2)
  doc.fontSize(9.5).text(managerNote || " ", tableLeft, doc.y, {
    width: tableWidth,
  })

  doc.end()
}
