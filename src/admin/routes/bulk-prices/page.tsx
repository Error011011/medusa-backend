import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Container,
  Heading,
  Text,
  Select,
  Input,
  Button,
  Label,
  toast,
} from "@medusajs/ui"
import { useEffect, useState } from "react"

type OperationType = "multiply" | "divide" | "add" | "subtract"

type SalesChannel = {
  id: string
  name: string
}

type StoreCurrency = {
  currency_code: string
  currency?: {
    name?: string
    symbol?: string
  }
}

const OPERATION_LABELS: Record<
  OperationType,
  { title: string; inputLabel: string; placeholder: string }
> = {
  multiply: {
    title: "Умножить (×)",
    inputLabel: "Множитель (коэффициент)",
    placeholder: "1.15",
  },
  divide: {
    title: "Разделить (÷)",
    inputLabel: "Делитель",
    placeholder: "1.2",
  },
  add: {
    title: "Прибавить (+)",
    inputLabel: "Сумма для прибавления",
    placeholder: "500",
  },
  subtract: {
    title: "Вычесть (−)",
    inputLabel: "Сумма для вычитания",
    placeholder: "300",
  },
}

const BulkPricesPage = () => {
  const [operation, setOperation] = useState<OperationType>("multiply")
  const [value, setValue] = useState("")
  const [currencyCode, setCurrencyCode] = useState("all")
  const [currencies, setCurrencies] = useState<StoreCurrency[]>([])
  const [roundTo, setRoundTo] = useState("1")
  const [salesChannels, setSalesChannels] = useState<SalesChannel[]>([])
  const [selectedChannel, setSelectedChannel] = useState("all")
  const [isLoading, setIsLoading] = useState(false)

  // Загружаем Sales Channels и активные валюты магазина
  useEffect(() => {
    const loadInitialData = async () => {
      try {
        const [channelsRes, storesRes] = await Promise.all([
          fetch("/admin/sales-channels?limit=100", { credentials: "include" }),
          fetch("/admin/stores", { credentials: "include" }),
        ])

        if (channelsRes.ok) {
          const channelsData = await channelsRes.json()
          setSalesChannels(channelsData.sales_channels || [])
        }

        if (storesRes.ok) {
          const storesData = await storesRes.json()
          const supportedCurrencies =
            storesData.stores?.[0]?.supported_currencies || []
          setCurrencies(supportedCurrencies)
        }
      } catch {
        // Оставляем базовые значения ("all") при ошибке сети
      }
    }

    loadInitialData()
  }, [])

  const handleApply = async () => {
    const numericValue = parseFloat(value.replace(",", "."))
    if (Number.isNaN(numericValue) || numericValue <= 0) {
      toast.error("Введите положительное число больше 0")
      return
    }

    setIsLoading(true)
    try {
      const res = await fetch("/admin/bulk-update-prices", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operation,
          value: numericValue,
          currency_code: currencyCode,
          sales_channel_id: selectedChannel,
          round_to: Number(roundTo) || 0,
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.message || "Ошибка обновления")

      toast.success(data.message || "Цены обновлены")
      setValue("")
    } catch (e: any) {
      toast.error(e.message || "Не удалось обновить цены")
    } finally {
      setIsLoading(false)
    }
  }

  const currentMeta = OPERATION_LABELS[operation]

  return (
    <Container className="max-w-xl p-6">
      <div className="mb-6">
        <Heading level="h1">Массовое изменение цен</Heading>
        <Text size="small" className="text-ui-fg-subtle mt-1">
          Пересчет базовых цен товаров в выбранном канале продаж и валюте
        </Text>
      </div>

      <div className="flex flex-col gap-y-4">
        {/* Выбор канала продаж */}
        <div>
          <Label className="mb-1.5 block">Канал продаж (Sales Channel)</Label>
          <Select value={selectedChannel} onValueChange={setSelectedChannel}>
            <Select.Trigger>
              <Select.Value placeholder="Выберите канал продаж" />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="all">Все каналы продаж (везде)</Select.Item>
              {salesChannels.map((channel) => (
                <Select.Item key={channel.id} value={channel.id}>
                  {channel.name}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>

        {/* Выбор операции */}
        <div>
          <Label className="mb-1.5 block">Операция</Label>
          <Select
            value={operation}
            onValueChange={(val) => setOperation(val as OperationType)}
          >
            <Select.Trigger>
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="multiply">
                {OPERATION_LABELS.multiply.title}
              </Select.Item>
              <Select.Item value="divide">
                {OPERATION_LABELS.divide.title}
              </Select.Item>
              <Select.Item value="add">
                {OPERATION_LABELS.add.title}
              </Select.Item>
              <Select.Item value="subtract">
                {OPERATION_LABELS.subtract.title}
              </Select.Item>
            </Select.Content>
          </Select>
        </div>

        {/* Значение и выбор валюты */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label className="mb-1.5 block">{currentMeta.inputLabel}</Label>
            <Input
              type="number"
              step="any"
              min="0"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={currentMeta.placeholder}
            />
          </div>

          <div>
            <Label className="mb-1.5 block">Валюта</Label>
            <Select value={currencyCode} onValueChange={setCurrencyCode}>
              <Select.Trigger>
                <Select.Value placeholder="Выберите валюту" />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="all">Все валюты</Select.Item>
                {currencies.map((c) => {
                  const code = c.currency_code.toUpperCase()
                  const name = c.currency?.name ? ` (${c.currency.name})` : ""
                  return (
                    <Select.Item key={c.currency_code} value={c.currency_code}>
                      {code}
                      {name}
                    </Select.Item>
                  )
                })}
              </Select.Content>
            </Select>
          </div>
        </div>

        {/* Округление */}
        <div>
          <Label className="mb-1.5 block">Округлять до</Label>
          <Select value={roundTo} onValueChange={setRoundTo}>
            <Select.Trigger>
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="0">Без округления (с копейками)</Select.Item>
              <Select.Item value="1">До целого числа (1)</Select.Item>
              <Select.Item value="10">До десятков (10)</Select.Item>
              <Select.Item value="100">До сотен (100)</Select.Item>
            </Select.Content>
          </Select>
        </div>

        <div className="pt-2">
          <Button onClick={handleApply} isLoading={isLoading} disabled={!value}>
            Применить изменения
          </Button>
        </div>
      </div>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Массовые цены",
})

export default BulkPricesPage
