import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { DetailWidgetProps, AdminOrder } from "@medusajs/framework/types"
import {
  Container,
  Heading,
  Text,
  Textarea,
  Button,
  toast,
  Badge,
  Switch,
  Label,
} from "@medusajs/ui"
import { useState } from "react"

type Attachment = {
  id?: string
  name: string
  url: string
}

const OrderExtrasWidget = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const initialAdminNote = (order.metadata?.admin_note as string) || ""
  const customerNote = (order.metadata?.customer_note as string) || ""
  const initialAttachments =
    (order.metadata?.attachments as Attachment[]) || []

  const [adminNote, setAdminNote] = useState(initialAdminNote)
  const [attachments, setAttachments] =
    useState<Attachment[]>(initialAttachments)
  const [isSaving, setIsSaving] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false)
  const [groupByCategory, setGroupByCategory] = useState(true)

  // Сохранение metadata заказа
  const saveOrderMetadata = async (
    updatedMetadata: Record<string, unknown>
  ) => {
    const response = await fetch(`/admin/orders/${order.id}`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        metadata: {
          ...order.metadata,
          ...updatedMetadata,
        },
      }),
    })

    if (!response.ok) {
      throw new Error("Не удалось обновить заказ")
    }
  }

  // 1. Сохранение комментария менеджера
  const handleSaveNote = async () => {
    setIsSaving(true)
    try {
      await saveOrderMetadata({ admin_note: adminNote })
      toast.success("Комментарий сохранен")
    } catch (e) {
      toast.error("Ошибка при сохранении комментария")
    } finally {
      setIsSaving(false)
    }
  }

  // 2. Загрузка и прикрепление файла
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return

    setIsUploading(true)
    try {
      const formData = new FormData()
      for (let i = 0; i < files.length; i++) {
        formData.append("files", files[i])
      }

      // Используем встроенный эндпоинт загрузки Medusa
      const uploadRes = await fetch("/admin/uploads", {
        method: "POST",
        credentials: "include",
        body: formData,
      })

      if (!uploadRes.ok) {
        throw new Error("Ошибка загрузки файла")
      }

      const { files: uploadedFiles } = await uploadRes.json()

      const newAttachments: Attachment[] = uploadedFiles.map(
        (f: any, idx: number) => ({
          id: f.id,
          name: files[idx]?.name || "Файл",
          url: f.url,
        })
      )

      const updatedList = [...attachments, ...newAttachments]
      await saveOrderMetadata({ attachments: updatedList })
      setAttachments(updatedList)
      toast.success("Файл прикреплен к заказу")
    } catch (err) {
      toast.error("Не удалось прикрепить файл")
    } finally {
      setIsUploading(false)
      e.target.value = ""
    }
  }

  // Удаление прикрепленного файла из списка заказа
  const handleRemoveAttachment = async (indexToRemove: number) => {
    try {
      const updatedList = attachments.filter((_, idx) => idx !== indexToRemove)
      await saveOrderMetadata({ attachments: updatedList })
      setAttachments(updatedList)
      toast.success("Файл откреплен")
    } catch {
      toast.error("Ошибка при удалении файла")
    }
  }

  // 3. Скачивание PDF с учетом переключателя категорий
  const handleDownloadPdf = async () => {
    setIsDownloadingPdf(true)
    try {
      const res = await fetch(
        `/admin/orders/${order.id}/pdf?groupByCategory=${groupByCategory}`,
        {
          method: "GET",
          credentials: "include",
        }
      )

      if (!res.ok) {
        throw new Error("Ошибка генерации PDF")
      }

      const blob = await res.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `order-${order.display_id}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.URL.revokeObjectURL(url)
    } catch {
      toast.error("Не удалось скачать PDF")
    } finally {
      setIsDownloadingPdf(false)
    }
  }

  return (
    <Container className="divide-y p-0">
      {/* Блок 1: Экспорт в PDF */}
      <div className="flex flex-col gap-y-3 px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <Heading level="h2">Документы</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              Бланк заказа в формате PDF
            </Text>
          </div>
          <Button
            variant="secondary"
            size="small"
            onClick={handleDownloadPdf}
            isLoading={isDownloadingPdf}
          >
            Скачать PDF
          </Button>
        </div>

        <div className="flex items-center gap-x-2 pt-1">
          <Switch
            id="group-by-category"
            size="small"
            checked={groupByCategory}
            onCheckedChange={setGroupByCategory}
          />
          <Label
            htmlFor="group-by-category"
            className="text-ui-fg-subtle cursor-pointer text-xs"
          >
            Разделять по категориям
          </Label>
        </div>
      </div>

      {/* Блок 2: Комментарии */}
      <div className="flex flex-col gap-y-3 px-6 py-4">
        <Heading level="h2">Комментарии</Heading>

        {customerNote ? (
          <div className="bg-ui-bg-subtle rounded-md p-3">
            <Badge size="2xsmall" color="blue" className="mb-1">
              От клиента
            </Badge>
            <Text size="small">{customerNote}</Text>
          </div>
        ) : (
          <Text size="small" className="text-ui-fg-muted">
            Комментарий клиента отсутствует
          </Text>
        )}

        <div className="flex flex-col gap-y-2 pt-1">
          <Text size="small" weight="plus">
            Заметка менеджера
          </Text>
          <Textarea
            placeholder="Введите внутренний комментарий к заказу..."
            value={adminNote}
            onChange={(e) => setAdminNote(e.target.value)}
            rows={3}
          />
          <div className="flex justify-end">
            <Button
              size="small"
              onClick={handleSaveNote}
              isLoading={isSaving}
              disabled={adminNote === initialAdminNote}
            >
              Сохранить
            </Button>
          </div>
        </div>
      </div>

      {/* Блок 3: Прикрепленные файлы */}
      <div className="flex flex-col gap-y-3 px-6 py-4">
        <div className="flex items-center justify-between">
          <Heading level="h2">Файлы к заказу</Heading>
          <label className="cursor-pointer">
            <input
              type="file"
              multiple
              className="hidden"
              onChange={handleFileUpload}
              disabled={isUploading}
            />
            <span className="bg-ui-button-neutral hover:bg-ui-button-neutral-hover text-ui-fg-base border-ui-border-base inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium shadow-xs">
              {isUploading ? "Загрузка..." : "+ Прикрепить"}
            </span>
          </label>
        </div>

        {attachments.length === 0 ? (
          <Text size="small" className="text-ui-fg-muted">
            Нет прикрепленных файлов
          </Text>
        ) : (
          <ul className="flex flex-col gap-y-2">
            {attachments.map((file, idx) => (
              <li
                key={idx}
                className="bg-ui-bg-subtle flex items-center justify-between rounded-md px-3 py-2 text-xs"
              >
                <a
                  href={file.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-ui-fg-interactive truncate pr-2 hover:underline"
                >
                  {file.name}
                </a>
                <button
                  type="button"
                  onClick={() => handleRemoveAttachment(idx)}
                  className="text-ui-fg-muted hover:text-ui-fg-error shrink-0"
                >
                  Удалить
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.side.after",
})

export default OrderExtrasWidget
