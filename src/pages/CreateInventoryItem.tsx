import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner"
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useNavigate } from "react-router-dom";
import { useForm, Controller } from "react-hook-form";
import { createIdMap, todayForInput } from "../../services/utils"
import { useAuth } from "../../services/AuthProvider"
import { Plus, RotateCcwIcon, X } from "lucide-react";
import {
    getProductsList,
    getProductVariantsList,
    getUnitsList,
    getLocationsList,
    postProduct,
    postInventoryItem
} from "../../services/api"
import DynamicBreadCrumb from "@/components/layout/DynamicBreadCrumb";
import { set } from "date-fns";
import { SubmitButton } from "@/components/ui/submit-button";
import { usePending } from "@/hooks/use-pending";
import { Combobox } from "@/components/ui/combobox";

const CreateInventoryItem = () => {
  const { pending, run } = usePending();

    const [sidebarCollapsed, setSidebarCollapsed] = useState(true)
    const [productCreated, setProductCreated] = useState(false)
    const [products, setProducts] = useState([])
    const [productVariants, setProductVariants] = useState([])
    const [variantsLoading, setVariantsLoading] = useState(true)
    const [productVariantTypes, setProductVariantTypes] = useState([])
    const [newProductVariants, setNewProductVariants] = useState([])
    const [currentAttributes, setCurrentAttributes] = useState({})
    const [units, setUnits] = useState([])
    const [locations, setLocations] = useState([])
    const { token } = useAuth()
    const businessId = localStorage.getItem("mp-business-id")
    const navigate = useNavigate()

    // react-hook-form setup
    const { register, handleSubmit, control, watch, reset, setValue } = useForm({
        defaultValues: {
            product_name: "",
            desc: "",
            quantity: "0",
            unit: "",
            track_code: "",
            notes: "",
            location_id: "",
            unit_cost: "0.0",
            unit_price: "0.0",
            reorder_level: "0",
            // A new stock row's quantity is a count; this says when it was
            // taken. Today unless the user picks an earlier day, never later.
            stock_counted_at: todayForInput(),
            newItemProduct: "",
            newItemProductVariant: "",
            newItemQuantity: 0,
            newItemLocation: "",
            newItemCost: 0,
            productVariantAttr: "",
            productVariantVal: ""
        },
    })

    const onProductCreate = async (data) => {

        const ReqData = {
            name: data.product_name,
            desc: data.desc,
            unit: data.unit
        }

        try {
            console.log("Form Data:", ReqData)
            const success = await postProduct(token, ReqData)

            if (success) {
                setProductCreated(true)
                toast.success("Product created successfully!")
            } else {
                toast.error("Failed to create product.")
            }
        } catch (error) {
            console.log("Error creating product:", error)
        }
    }

    const onInventoryItemCreate = async (data) => {

        if (data.stock_counted_at && data.stock_counted_at > todayForInput()) {
            toast.error("A stock count cannot be dated in the future.")
            return
        }

        const ReqData = {
            product: parseInt(data.newItemProduct),
            product_var: parseInt(data.newItemProductVariant),
            location: parseInt(data.newItemLocation),
            quantity: parseInt(data.newItemQuantity),
            unit_cost: parseFloat(data.unit_cost),
            unit_price: parseFloat(data.unit_price),
            reorder_level: parseInt(data.reorder_level),
            notes: data.notes,
            // On hand and reserved are not sent: the server sets on hand to
            // the quantity, and nothing is reserved.
            // Left out when cleared: the server then dates the count today.
            stock_counted_at: data.stock_counted_at || undefined
        }

        console.log("Inventory Item Data:", ReqData)

        try {
            const success = await postInventoryItem(token, businessId, ReqData)

            if (success) {
                toast.success("Inventory item created successfully!")
                navigate("/inventory");
            } else {
                toast.error("Failed to create inventory item.")
            }
        } catch (error) {
            console.log("Error creating inventory item:", error)
        }
    }

    const addProductVariantAttr = (productVariantAttr, productVariantVal) => {
        if (!productVariantAttr || !productVariantVal) return;

        const selectedVariantType = productVariantTypes[productVariantAttr]
        setCurrentAttributes(prevAttributes => ({
            ...prevAttributes,
            [selectedVariantType.name]: productVariantVal, // add or update
        }))
        reset({ productVariantAttr: "", productVariantVal: "" }, { keepValues: true })
    }

    const addProductVariant = () => {
        setProductVariants([...productVariants, {
            "attributes": currentAttributes
        }])

        setCurrentAttributes(() =>
            Object.keys(currentAttributes).reduce((acc, key) => {
                acc[key] = ""
                return acc
            }, {})
        )
    }

    const fetchProducts = async () => {
        if (!token) return;

        try {
            const products = await getProductsList(token)
            if (products) {
                const productMap = createIdMap(products)
                setProducts(productMap)
            } else {
                toast.error("Failed to fetch products")
            }
        } catch (error) {
            console.log("Error fetching products:", error)
            toast.error("Failed to fetch products")
        }
    }

    const fetchProductVariants = async () => {
        if (!token) return;

        try {
            // Only variants that are not stocked yet. One already carrying an
            // inventory item would just create a duplicate, and listing them
            // all made it impossible to see which still needed one.
            const products = await getProductVariantsList(
                token, "?has_inventory_item=false")
            if (products) {
                const productMap = createIdMap(products)
                setProductVariants(productMap)
            } else {
                toast.error("Failed to fetch product variants.")
            }
        } catch (error) {
            console.log("Error fetching product variants:", error)
            toast.error("Failed to fetch product  variants.")
        } finally {
            setVariantsLoading(false)
        }
    }

    const variantOptions = useMemo(
        () => Object.entries(productVariants || {}).map(([value, item]) => ({
            value,
            label: item.name,
        })),
        [productVariants])

    useEffect(() => {

        const fetchUnits = async () => {
            try {
                const units = await getUnitsList(token)
                if (units) {
                    const unitsMap = createIdMap(units)
                    setUnits(unitsMap)
                } else {
                    toast.error("Failed to fetch units")
                }
            } catch (error) {
                console.log("Error fetching units:", error)
                toast.error("Failed to fetch units")
            }
        }

        const fetchLocations = async () => {
            try {
                const locations = await getLocationsList(token)
                if (locations) {
                    const locationsMap = createIdMap(locations)
                    setLocations(locationsMap)
                } else {
                    toast.error("Failed to fetch locations")
                }
            } catch (error) {
                console.log("Error fetching locations:", error)
                toast.error("Failed to fetch locations")
            }
        }

        fetchProductVariants()
        fetchProducts()
        fetchUnits()
        fetchLocations()
    }, [token])

    useEffect(() => {
        if (productCreated) {
            fetchProductVariants()
            fetchProducts()
            setProductCreated(false)
        }
    }, [productCreated])

    return (
        <div className="min-h-screen bg-background">
            <Sidebar onCollapseChange={setSidebarCollapsed} />
            <div className={`${sidebarCollapsed ? "ml-16" : "ml-64"} transition-all duration-300 flex flex-col`}>
                <Header />

                <main className="flex-1 p-6 space-y-6">
                    {/* Breadcrumb */}
                    <DynamicBreadCrumb />

                    <div className="flex items-center justify-between">
                        {/*<form onSubmit={handleSubmit(run(onProductCreate))} className="flex flex-row w-[48%] gap-12">
                            First Column
                             <div className="flex flex-col flex-wrap flex-1">
                                <h2 className="text-lg font-semibold mb-6">Add New Product (Optional)</h2>

                                <div className="flex gap-6 mb-6">
                                    <div className="flex-1 space-y-1">
                                        <Label htmlFor="product_name">Name</Label>
                                        <Input id="product_name" type="text" {...register("product_name")} />
                                    </div>
                                    <div className="flex-1 space-y-1">
                                        <Label htmlFor="unit">Unit</Label>
                                        <Controller
                                            name="unit"
                                            control={control}
                                            render={({ field }) => (
                                                <Select onValueChange={field.onChange} value={field.value}>
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Select Unit"></SelectValue>
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {units && Object.keys(units).length > 0 && Object.entries(units).map(([key, unit]) => (
                                                            <SelectItem value={key} key={key}>
                                                                {unit.name}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            )}
                                        />
                                    </div>
                                </div>

                                <div className="mb-2 space-y-1">
                                    <Label htmlFor="desc">Description</Label>
                                    <Textarea id="desc" {...register("desc")} placeholder="Add product description here..." rows={6} />
                                </div>

                                <div className="flex flex-col flex-wrap flex-1">
                                    {currentAttributes && Object.keys(currentAttributes).length > 0 && <div className="flex flex-col mb-2 gap-2">
                                        {Object.entries(currentAttributes).map(([key, value], entryIndex) => (
                                            <div
                                                key={`${entryIndex}`}
                                                className="flex w-full gap-4"
                                            >
                                                <div className="w-[50%] space-y-1">
                                                    <Input
                                                        id="productVariantKey"
                                                        type="text"
                                                        disabled={true}
                                                        value={key}
                                                    />
                                                </div>

                                                <div className="w-[50%] space-y-1">
                                                    <Input
                                                        id="productVariantVal"
                                                        type="text"
                                                        value={currentAttributes[key]}
                                                        onChange={(e) => setCurrentAttributes((prev) => ({
                                                            ...prev,
                                                            [key]: e.target.value,   // update only this key
                                                        }))
                                                        }
                                                    />
                                                </div>

                                                <div className="w-[5%] space-y-1">
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        onClick={() =>
                                                            setCurrentAttributes((prev) => Object.fromEntries(
                                                                Object.entries(prev).filter(([attrKey]) => attrKey !== key)
                                                            ))
                                                        }
                                                        className="w-full"
                                                    >
                                                        <X />
                                                    </Button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>}

                                    {
                                        Object.keys(currentAttributes).length < 3 &&
                                        <div className="flex gap-4 mb-2 items-end">
                                            <div className="w-[50%] space-y-1">
                                                <Label htmlFor="productVariantAttr">Select Attribute</Label>
                                                <Controller
                                                    name="productVariantAttr"
                                                    control={control}
                                                    render={({ field }) => (
                                                        <Select onValueChange={field.onChange} value={field.value}>
                                                            <SelectTrigger><SelectValue placeholder="Select Attribute" /></SelectTrigger>
                                                            <SelectContent>
                                                                {productVariantTypes && Object.keys(productVariantTypes).length > 0 && Object.entries(productVariantTypes).map(([key, item]) => (
                                                                    <SelectItem key={key} value={key}>
                                                                        {item.name}
                                                                    </SelectItem>
                                                                ))}
                                                            </SelectContent>
                                                        </Select>
                                                    )}
                                                />
                                            </div>

                                            <div className="w-[50%] space-y-1">
                                                <Label htmlFor="productVariantVal">Value</Label>
                                                <Input id="productVariantVal" type="text" {...register("productVariantVal")} />
                                            </div>

                                            {
                                                Object.keys(currentAttributes).length != 0 &&
                                                <div className="w-[5%]">

                                                </div>
                                            }


                                        </div>
                                    }

                                    <div className="flex gap-4 mb-1">

                                        <div className="w-[50%] flex items-end">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                onClick={() =>
                                                    addProductVariantAttr(watch("productVariantAttr"), watch("productVariantVal") || "")
                                                }
                                                className="w-full"
                                                disabled={Object.keys(currentAttributes).length == 3 ? true : false}
                                            >
                                                {Object.keys(currentAttributes).length == 3 ? "Max. 3 attributes allowed" :
                                                    <>
                                                        <Plus className="h-4 w-4 mr-2" />
                                                        Add Attribute
                                                    </>}
                                            </Button>
                                        </div>

                                        <div className="w-[50%] flex items-end">
                                            <Button
                                                type="button"
                                                onClick={addProductVariant}
                                                className="w-full"
                                            >
                                                <Plus className="h-4 w-4 mr-2" />
                                                Create Variant
                                            </Button>
                                        </div>

                                        {Object.keys(currentAttributes).length != 0 &&
                                            <div className="w-[5%] space-y-1">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={() =>
                                                        setCurrentAttributes({})
                                                    }
                                                    className="w-full"
                                                >
                                                    <RotateCcwIcon />
                                                </Button>
                                            </div>
                                        }
                                    </div> */}

                                    {/* Product Variants */}
                                    {/* {productVariants && productVariants.length > 0 &&
                                        <div className="mb-6">
                                            <div className="space-y-[10px] flex flex-col-reverse gap-[2px] h-[250px] overflow-y-auto">

                                                {productVariants.map((item, idx) => (
                                                    <div
                                                        key={`${item.id}-${idx}`}
                                                        className="bg-card rounded-lg min-h-[35px] py-0.5 flex items-center px-4 gap-4 border border-border scrollbar-none"
                                                    >
                                                        <div>{idx + 1}.</div>
                                                        {<div className="font-sm flex flex-1">
                                                            {Object.values(item.attributes).join(" / ")}
                                                        </div>}
                                                        <Button
                                                            type="button"
                                                            variant="unstyled"
                                                            className="p-[0] hover:"
                                                            onClick={() => {
                                                                setProductVariants(prev => prev.filter((_, i) => i !== idx))
                                                            }}>
                                                            <X cursor={'pointer'} />
                                                        </Button>
                                                    </div>
                                                ))}
                                                <h2 className="text-sm font-semibold mb-6">Product Variants</h2>
                                            </div>
                                        </div>
                                    }
                                </div>

                                <div className="flex justify-end gap-3 mt-auto">
                                    <SubmitButton type="submit" pending={pending} pendingLabel="Creating…">Create Product And Variants</SubmitButton>
                                </div>
                            </div>
                                
                        </form> */}

                        <form onSubmit={handleSubmit(run(onInventoryItemCreate))} className="flex flex-row w-[48%] gap-12">

                            {/* Second Column */}
                            <div className="flex flex-col flex-wrap flex-1">
                                <h2 className="text-lg font-semibold mb-6">Add Inventory Item</h2>

                                {/* One 4-column grid for every row, so the fields line up: product and
                                    location take two columns each, the numbers one each, the count
                                    date two. */}
                                <div className="grid grid-cols-4 gap-6 mb-6">
                                    <div className="col-span-2 space-y-1">
                                        <Label htmlFor="newItemProduct">Select Product</Label>
                                        <Controller
                                            name="newItemProduct"
                                            control={control}
                                            render={({ field }) => (
                                                <Combobox
                                                    id="newItemProduct"
                                                    options={variantOptions}
                                                    value={field.value}
                                                    onChange={field.onChange}
                                                    loading={variantsLoading}
                                                    /* The list is filtered to unstocked variants, so empty
                                                       is a real answer rather than a failure - every product
                                                       already has an item. It is said in the field and again
                                                       in the popup, because the field is what a user reads
                                                       before clicking and the popup is what they read
                                                       after. */
                                                    placeholder={
                                                        variantsLoading || variantOptions.length > 0
                                                            ? "Select product"
                                                            : "Every product already has an inventory item"
                                                    }
                                                    emptyText="Every product already has an inventory item"
                                                    notFoundText="No product matches that."
                                                />
                                            )}
                                        />
                                    </div>
                                    <div className="col-span-2 space-y-1">
                                        <Label htmlFor="newItemLocation">Location</Label>
                                        <Controller
                                            name="newItemLocation"
                                            control={control}
                                            render={({ field }) => (
                                                <Select onValueChange={field.onChange} value={field.value}>
                                                    <SelectTrigger><SelectValue placeholder="Select location" /></SelectTrigger>
                                                    <SelectContent>
                                                        {locations && Object.keys(locations).length > 0 && Object.entries(locations).map(([key, item]) => (
                                                            <SelectItem key={key} value={key}>
                                                                {item.name}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            )}
                                        />
                                    </div>

                                </div>

                                <div className="grid grid-cols-4 gap-6 mb-6">
                                    <div className="space-y-1">
                                        <Label htmlFor="newItemQuantity">Quantity</Label>
                                        <Input id="newItemQuantity" type="number" {...register("newItemQuantity")} />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="unit_cost">Opening cost</Label>
                                        <Input id="unit_cost" type="number" step="0.01" {...register("unit_cost")} />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="unit_price">Unit Price</Label>
                                        <Input id="unit_price" type="number" {...register("unit_price")} />
                                    </div>
                                    <div className="space-y-1">
                                        <Label htmlFor="reorder_level">Reorder Level</Label>
                                        <Input id="reorder_level" type="number" {...register("reorder_level")} />
                                    </div>
                                </div>

                                <div className="grid grid-cols-4 gap-6 mb-6">
                                    <div className="col-span-2 space-y-1">
                                        <Label htmlFor="stock_counted_at">Stock counted at</Label>
                                        <Input id="stock_counted_at" type="date" max={todayForInput()}
                                            {...register("stock_counted_at")} />
                                        <p className="text-xs text-muted-foreground">
                                            The day you counted this stock. Sales and purchases dated on or before it do not move this stock.
                                        </p>
                                    </div>
                                </div>

                                <div className="grid grid-cols-4 gap-6 mb-6">
                                    <div className="col-span-4 space-y-1">
                                        <Label htmlFor="notes">Notes</Label>
                                        <Textarea id="notes" {...register("notes")} placeholder="Add notes here." rows={6} />
                                    </div>
                                </div>

                                <div className="flex justify-end gap-3 mt-auto">
                                    <SubmitButton type="submit" pending={pending} pendingLabel="Creating…">Create Inventory Item</SubmitButton>
                                </div>
                            </div>
                        </form>
                    </div>
                </main>
            </div>
        </div>
    );
}

export default CreateInventoryItem;