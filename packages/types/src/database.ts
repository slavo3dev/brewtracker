export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          created_at: string
          google_review_url: string | null
          id: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          google_review_url?: string | null
          id?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          google_review_url?: string | null
          id?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      client_deliveries: {
        Row: {
          client_id: string
          confirmed_at: string
          created_at: string
          delivered_by: string
          id: string
          machine_id: string | null
          reserve_snapshot_id: string
          source_visit_id: string
          stop_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          confirmed_at: string
          created_at?: string
          delivered_by: string
          id?: string
          machine_id?: string | null
          reserve_snapshot_id: string
          source_visit_id: string
          stop_id: string
          updated_at?: string
        }
        Update: {
          client_id?: string
          confirmed_at?: string
          created_at?: string
          delivered_by?: string
          id?: string
          machine_id?: string | null
          reserve_snapshot_id?: string
          source_visit_id?: string
          stop_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_deliveries_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_deliveries_delivered_by_fkey"
            columns: ["delivered_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_deliveries_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_deliveries_reserve_snapshot_id_fkey"
            columns: ["reserve_snapshot_id"]
            isOneToOne: false
            referencedRelation: "client_reserve_snapshots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_deliveries_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "stops"
            referencedColumns: ["id"]
          },
        ]
      }
      client_delivery_items: {
        Row: {
          actual_quantity: number
          base_unit_snapshot: string
          created_at: string
          delivery_id: string
          entered_issue_quantity: number
          entered_loose_quantity: number
          id: string
          issue_unit_snapshot: string
          movement_id: string | null
          normalized_unit: string
          package_description_snapshot: string | null
          par_level: number
          product_id: string
          recommended_quantity: number
          reserve_before_quantity: number
          units_per_issue_unit_snapshot: number
        }
        ComputedFields: never
        Insert: {
          actual_quantity: number
          base_unit_snapshot: string
          created_at?: string
          delivery_id: string
          entered_issue_quantity?: number
          entered_loose_quantity?: number
          id?: string
          issue_unit_snapshot: string
          movement_id?: string | null
          normalized_unit: string
          package_description_snapshot?: string | null
          par_level: number
          product_id: string
          recommended_quantity: number
          reserve_before_quantity: number
          units_per_issue_unit_snapshot: number
        }
        Update: {
          actual_quantity?: number
          base_unit_snapshot?: string
          created_at?: string
          delivery_id?: string
          entered_issue_quantity?: number
          entered_loose_quantity?: number
          id?: string
          issue_unit_snapshot?: string
          movement_id?: string | null
          normalized_unit?: string
          package_description_snapshot?: string | null
          par_level?: number
          product_id?: string
          recommended_quantity?: number
          reserve_before_quantity?: number
          units_per_issue_unit_snapshot?: number
        }
        Relationships: [
          {
            foreignKeyName: "client_delivery_items_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "client_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_delivery_items_movement_id_fkey"
            columns: ["movement_id"]
            isOneToOne: false
            referencedRelation: "inventory_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_delivery_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "inventory_products"
            referencedColumns: ["id"]
          },
        ]
      }
      client_inventory_products: {
        Row: {
          client_id: string
          created_at: string
          display_order: number
          id: string
          is_active: boolean
          is_required: boolean
          par_level: number | null
          product_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          is_required?: boolean
          par_level?: number | null
          product_id: string
          updated_at?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          is_required?: boolean
          par_level?: number | null
          product_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_inventory_products_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_inventory_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "inventory_products"
            referencedColumns: ["id"]
          },
        ]
      }
      client_reserve_snapshot_items: {
        Row: {
          base_unit_snapshot: string
          created_at: string
          entered_issue_quantity: number
          entered_loose_quantity: number
          id: string
          issue_unit_snapshot: string
          normalized_quantity: number
          normalized_unit: string
          package_description_snapshot: string | null
          product_id: string
          snapshot_id: string
          units_per_issue_unit_snapshot: number
        }
        ComputedFields: never
        Insert: {
          base_unit_snapshot: string
          created_at?: string
          entered_issue_quantity?: number
          entered_loose_quantity?: number
          id?: string
          issue_unit_snapshot: string
          normalized_quantity: number
          normalized_unit: string
          package_description_snapshot?: string | null
          product_id: string
          snapshot_id: string
          units_per_issue_unit_snapshot: number
        }
        Update: {
          base_unit_snapshot?: string
          created_at?: string
          entered_issue_quantity?: number
          entered_loose_quantity?: number
          id?: string
          issue_unit_snapshot?: string
          normalized_quantity?: number
          normalized_unit?: string
          package_description_snapshot?: string | null
          product_id?: string
          snapshot_id?: string
          units_per_issue_unit_snapshot?: number
        }
        Relationships: [
          {
            foreignKeyName: "client_reserve_snapshot_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "inventory_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_reserve_snapshot_items_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "client_reserve_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      client_reserve_snapshots: {
        Row: {
          client_id: string
          created_at: string
          id: string
          machine_id: string | null
          recorded_at: string
          recorded_by: string
          source_visit_id: string
          stage: Database["public"]["Enums"]["client_reserve_snapshot_stage"]
          stop_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          machine_id?: string | null
          recorded_at: string
          recorded_by: string
          source_visit_id: string
          stage: Database["public"]["Enums"]["client_reserve_snapshot_stage"]
          stop_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          machine_id?: string | null
          recorded_at?: string
          recorded_by?: string
          source_visit_id?: string
          stage?: Database["public"]["Enums"]["client_reserve_snapshot_stage"]
          stop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_reserve_snapshots_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_reserve_snapshots_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_reserve_snapshots_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_reserve_snapshots_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "stops"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          address: string | null
          business_type: Database["public"]["Enums"]["inventory_business_type"]
          city: string | null
          contact_email: string | null
          contact_name: string | null
          contact_phone: string | null
          created_at: string
          geofence_radius_meters: number
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          region: string | null
          service_email: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          business_type?: Database["public"]["Enums"]["inventory_business_type"]
          city?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          geofence_radius_meters?: number
          id?: string
          latitude?: number | null
          longitude?: number | null
          name: string
          region?: string | null
          service_email?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          business_type?: Database["public"]["Enums"]["inventory_business_type"]
          city?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          geofence_radius_meters?: number
          id?: string
          latitude?: number | null
          longitude?: number | null
          name?: string
          region?: string | null
          service_email?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      inventory_audit_items: {
        Row: {
          audit_id: string
          created_at: string
          id: string
          product_id: string
          quantity: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audit_id: string
          created_at?: string
          id?: string
          product_id: string
          quantity: number
          updated_at?: string
        }
        Update: {
          audit_id?: string
          created_at?: string
          id?: string
          product_id?: string
          quantity?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_audit_items_audit_id_fkey"
            columns: ["audit_id"]
            isOneToOne: false
            referencedRelation: "inventory_audits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_audit_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "inventory_products"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_audits: {
        Row: {
          client_id: string
          counted_at: string
          counted_by: string
          created_at: string
          id: string
          machine_id: string
          source_visit_id: string
          stop_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          counted_at: string
          counted_by: string
          created_at?: string
          id?: string
          machine_id: string
          source_visit_id: string
          stop_id: string
          updated_at?: string
        }
        Update: {
          client_id?: string
          counted_at?: string
          counted_by?: string
          created_at?: string
          id?: string
          machine_id?: string
          source_visit_id?: string
          stop_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_audits_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_audits_counted_by_fkey"
            columns: ["counted_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_audits_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_audits_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "stops"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_locations: {
        Row: {
          client_id: string | null
          created_at: string
          driver_id: string | null
          id: string
          location_type: Database["public"]["Enums"]["inventory_location_type"]
          machine_id: string | null
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          created_at?: string
          driver_id?: string | null
          id?: string
          location_type: Database["public"]["Enums"]["inventory_location_type"]
          machine_id?: string | null
          warehouse_id?: string | null
        }
        Update: {
          client_id?: string | null
          created_at?: string
          driver_id?: string | null
          id?: string
          location_type?: Database["public"]["Enums"]["inventory_location_type"]
          machine_id?: string | null
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_locations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_locations_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_locations_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_locations_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_movements: {
        Row: {
          base_unit_snapshot: string
          created_at: string
          entered_issue_quantity: number
          entered_loose_quantity: number
          from_location_id: string | null
          id: string
          issue_unit_snapshot: string
          machine_id: string | null
          movement_type: Database["public"]["Enums"]["inventory_movement_type"]
          normalized_quantity: number
          normalized_unit: string
          occurred_at: string
          package_description_snapshot: string | null
          product_id: string
          recorded_by: string
          source_visit_id: string | null
          stop_id: string | null
          to_location_id: string | null
          units_per_issue_unit_snapshot: number
        }
        ComputedFields: never
        Insert: {
          base_unit_snapshot: string
          created_at?: string
          entered_issue_quantity?: number
          entered_loose_quantity?: number
          from_location_id?: string | null
          id?: string
          issue_unit_snapshot: string
          machine_id?: string | null
          movement_type: Database["public"]["Enums"]["inventory_movement_type"]
          normalized_quantity: number
          normalized_unit: string
          occurred_at: string
          package_description_snapshot?: string | null
          product_id: string
          recorded_by: string
          source_visit_id?: string | null
          stop_id?: string | null
          to_location_id?: string | null
          units_per_issue_unit_snapshot: number
        }
        Update: {
          base_unit_snapshot?: string
          created_at?: string
          entered_issue_quantity?: number
          entered_loose_quantity?: number
          from_location_id?: string | null
          id?: string
          issue_unit_snapshot?: string
          machine_id?: string | null
          movement_type?: Database["public"]["Enums"]["inventory_movement_type"]
          normalized_quantity?: number
          normalized_unit?: string
          occurred_at?: string
          package_description_snapshot?: string | null
          product_id?: string
          recorded_by?: string
          source_visit_id?: string | null
          stop_id?: string | null
          to_location_id?: string | null
          units_per_issue_unit_snapshot?: number
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_from_location_id_fkey"
            columns: ["from_location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "inventory_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "stops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_to_location_id_fkey"
            columns: ["to_location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_product_business_types: {
        Row: {
          business_type: Database["public"]["Enums"]["inventory_business_type"]
          created_at: string
          product_id: string
        }
        ComputedFields: never
        Insert: {
          business_type: Database["public"]["Enums"]["inventory_business_type"]
          created_at?: string
          product_id: string
        }
        Update: {
          business_type?: Database["public"]["Enums"]["inventory_business_type"]
          created_at?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_product_business_types_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "inventory_products"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_products: {
        Row: {
          allows_loose_units: boolean
          allows_partial_base_unit: boolean
          base_unit: string
          category: Database["public"]["Enums"]["inventory_product_category"]
          created_at: string
          id: string
          is_active: boolean
          issue_unit: string
          name: string
          package_description: string | null
          sku: string | null
          sort_order: number
          unit_label: string
          units_per_issue_unit: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allows_loose_units?: boolean
          allows_partial_base_unit?: boolean
          base_unit: string
          category: Database["public"]["Enums"]["inventory_product_category"]
          created_at?: string
          id?: string
          is_active?: boolean
          issue_unit: string
          name: string
          package_description?: string | null
          sku?: string | null
          sort_order?: number
          unit_label: string
          units_per_issue_unit: number
          updated_at?: string
        }
        Update: {
          allows_loose_units?: boolean
          allows_partial_base_unit?: boolean
          base_unit?: string
          category?: Database["public"]["Enums"]["inventory_product_category"]
          created_at?: string
          id?: string
          is_active?: boolean
          issue_unit?: string
          name?: string
          package_description?: string | null
          sku?: string | null
          sort_order?: number
          unit_label?: string
          units_per_issue_unit?: number
          updated_at?: string
        }
        Relationships: []
      }
      inventory_reconciliation_items: {
        Row: {
          base_unit_snapshot: string
          created_at: string
          expected_quantity: number | null
          id: string
          issue_unit_snapshot: string
          normalized_unit: string
          package_description_snapshot: string | null
          physical_quantity: number
          product_id: string
          reason: string | null
          reconciliation_id: string
          units_per_issue_unit_snapshot: number
          variance_quantity: number | null
        }
        ComputedFields: never
        Insert: {
          base_unit_snapshot: string
          created_at?: string
          expected_quantity?: number | null
          id?: string
          issue_unit_snapshot: string
          normalized_unit: string
          package_description_snapshot?: string | null
          physical_quantity: number
          product_id: string
          reason?: string | null
          reconciliation_id: string
          units_per_issue_unit_snapshot: number
          variance_quantity?: never
        }
        Update: {
          base_unit_snapshot?: string
          created_at?: string
          expected_quantity?: number | null
          id?: string
          issue_unit_snapshot?: string
          normalized_unit?: string
          package_description_snapshot?: string | null
          physical_quantity?: number
          product_id?: string
          reason?: string | null
          reconciliation_id?: string
          units_per_issue_unit_snapshot?: number
          variance_quantity?: never
        }
        Relationships: [
          {
            foreignKeyName: "inventory_reconciliation_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "inventory_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_reconciliation_items_reconciliation_id_fkey"
            columns: ["reconciliation_id"]
            isOneToOne: false
            referencedRelation: "inventory_reconciliations"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_reconciliations: {
        Row: {
          confirmed_at: string | null
          confirmed_by: string | null
          counted_at: string
          counted_by: string
          created_at: string
          driver_id: string
          id: string
          inventory_location_id: string
          notes: string | null
          status: Database["public"]["Enums"]["inventory_reconciliation_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string | null
          confirmed_by?: string | null
          counted_at?: string
          counted_by: string
          created_at?: string
          driver_id: string
          id?: string
          inventory_location_id: string
          notes?: string | null
          status?: Database["public"]["Enums"]["inventory_reconciliation_status"]
          updated_at?: string
        }
        Update: {
          confirmed_at?: string | null
          confirmed_by?: string | null
          counted_at?: string
          counted_by?: string
          created_at?: string
          driver_id?: string
          id?: string
          inventory_location_id?: string
          notes?: string | null
          status?: Database["public"]["Enums"]["inventory_reconciliation_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_reconciliations_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_reconciliations_counted_by_fkey"
            columns: ["counted_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_reconciliations_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_reconciliations_inventory_location_id_fkey"
            columns: ["inventory_location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_restock_drop_items: {
        Row: {
          actual_quantity: number
          counted_quantity: number
          created_at: string
          id: string
          movement_from: string
          movement_to: string
          par_level: number
          product_id: string
          recommended_quantity: number
          restock_drop_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_quantity: number
          counted_quantity: number
          created_at?: string
          id?: string
          movement_from?: string
          movement_to?: string
          par_level: number
          product_id: string
          recommended_quantity: number
          restock_drop_id: string
          updated_at?: string
        }
        Update: {
          actual_quantity?: number
          counted_quantity?: number
          created_at?: string
          id?: string
          movement_from?: string
          movement_to?: string
          par_level?: number
          product_id?: string
          recommended_quantity?: number
          restock_drop_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_restock_drop_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "inventory_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_restock_drop_items_restock_drop_id_fkey"
            columns: ["restock_drop_id"]
            isOneToOne: false
            referencedRelation: "inventory_restock_drops"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_restock_drops: {
        Row: {
          audit_id: string
          client_id: string
          confirmed_at: string
          created_at: string
          id: string
          machine_id: string
          source_driver_id: string
          source_visit_id: string
          stop_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audit_id: string
          client_id: string
          confirmed_at: string
          created_at?: string
          id?: string
          machine_id: string
          source_driver_id: string
          source_visit_id: string
          stop_id: string
          updated_at?: string
        }
        Update: {
          audit_id?: string
          client_id?: string
          confirmed_at?: string
          created_at?: string
          id?: string
          machine_id?: string
          source_driver_id?: string
          source_visit_id?: string
          stop_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_restock_drops_audit_id_fkey"
            columns: ["audit_id"]
            isOneToOne: false
            referencedRelation: "inventory_audits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_restock_drops_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_restock_drops_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_restock_drops_source_driver_id_fkey"
            columns: ["source_driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_restock_drops_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "stops"
            referencedColumns: ["id"]
          },
        ]
      }
      location_pings: {
        Row: {
          accuracy_meters: number | null
          created_at: string
          driver_id: string
          heading: number | null
          id: string
          latitude: number
          longitude: number
          recorded_at: string
          route_id: string | null
          speed_meters_per_second: number | null
        }
        ComputedFields: never
        Insert: {
          accuracy_meters?: number | null
          created_at?: string
          driver_id: string
          heading?: number | null
          id?: string
          latitude: number
          longitude: number
          recorded_at?: string
          route_id?: string | null
          speed_meters_per_second?: number | null
        }
        Update: {
          accuracy_meters?: number | null
          created_at?: string
          driver_id?: string
          heading?: number | null
          id?: string
          latitude?: number
          longitude?: number
          recorded_at?: string
          route_id?: string | null
          speed_meters_per_second?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "location_pings_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_pings_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      machine_assignment_history: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          client_id: string | null
          created_at: string
          id: string
          is_initial_snapshot: boolean
          machine_id: string
          notes: string | null
          region: string | null
          unassigned_at: string | null
          unassigned_by: string | null
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          client_id?: string | null
          created_at?: string
          id?: string
          is_initial_snapshot?: boolean
          machine_id: string
          notes?: string | null
          region?: string | null
          unassigned_at?: string | null
          unassigned_by?: string | null
          warehouse_id?: string | null
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          client_id?: string | null
          created_at?: string
          id?: string
          is_initial_snapshot?: boolean
          machine_id?: string
          notes?: string | null
          region?: string | null
          unassigned_at?: string | null
          unassigned_by?: string | null
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "machine_assignment_history_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machine_assignment_history_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machine_assignment_history_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machine_assignment_history_unassigned_by_fkey"
            columns: ["unassigned_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machine_assignment_history_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      machine_lifecycle_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          id: string
          machine_id: string
          new_status: Database["public"]["Enums"]["machine_status"]
          previous_status: Database["public"]["Enums"]["machine_status"] | null
          reason: string
          region: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          id?: string
          machine_id: string
          new_status: Database["public"]["Enums"]["machine_status"]
          previous_status?: Database["public"]["Enums"]["machine_status"] | null
          reason: string
          region: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          id?: string
          machine_id?: string
          new_status?: Database["public"]["Enums"]["machine_status"]
          previous_status?: Database["public"]["Enums"]["machine_status"] | null
          reason?: string
          region?: string
        }
        Relationships: [
          {
            foreignKeyName: "machine_lifecycle_history_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machine_lifecycle_history_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
        ]
      }
      machine_meter_readings: {
        Row: {
          archive_total: number
          created_at: string
          id: string
          machine_id: string
          notes: string | null
          reading: number
          recorded_at: string
          recorded_by: string | null
          service_stop_id: string | null
          source_visit_id: string
        }
        ComputedFields: never
        Insert: {
          archive_total: number
          created_at?: string
          id?: string
          machine_id: string
          notes?: string | null
          reading: number
          recorded_at?: string
          recorded_by?: string | null
          service_stop_id?: string | null
          source_visit_id: string
        }
        Update: {
          archive_total?: number
          created_at?: string
          id?: string
          machine_id?: string
          notes?: string | null
          reading?: number
          recorded_at?: string
          recorded_by?: string | null
          service_stop_id?: string | null
          source_visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "machine_meter_readings_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machine_meter_readings_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machine_meter_readings_service_stop_id_fkey"
            columns: ["service_stop_id"]
            isOneToOne: false
            referencedRelation: "stops"
            referencedColumns: ["id"]
          },
        ]
      }
      machine_service_confirmations: {
        Row: {
          client_id: string
          confirmed_at: string
          confirmed_by: string
          created_at: string
          id: string
          machine_id: string
          outcome: string
          reason: string | null
          source_visit_id: string
          stop_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          confirmed_at: string
          confirmed_by: string
          created_at?: string
          id?: string
          machine_id: string
          outcome: string
          reason?: string | null
          source_visit_id: string
          stop_id: string
        }
        Update: {
          client_id?: string
          confirmed_at?: string
          confirmed_by?: string
          created_at?: string
          id?: string
          machine_id?: string
          outcome?: string
          reason?: string | null
          source_visit_id?: string
          stop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "machine_service_confirmations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machine_service_confirmations_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machine_service_confirmations_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machine_service_confirmations_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "stops"
            referencedColumns: ["id"]
          },
        ]
      }
      machines: {
        Row: {
          client_id: string | null
          created_at: string
          id: string
          installed_at: string | null
          last_service_at: string | null
          model: string | null
          name: string | null
          qr_code: string | null
          region: string | null
          serial_number: string | null
          status: Database["public"]["Enums"]["machine_status"]
          updated_at: string
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          created_at?: string
          id?: string
          installed_at?: string | null
          last_service_at?: string | null
          model?: string | null
          name?: string | null
          qr_code?: string | null
          region?: string | null
          serial_number?: string | null
          status?: Database["public"]["Enums"]["machine_status"]
          updated_at?: string
          warehouse_id?: string | null
        }
        Update: {
          client_id?: string | null
          created_at?: string
          id?: string
          installed_at?: string | null
          last_service_at?: string | null
          model?: string | null
          name?: string | null
          qr_code?: string | null
          region?: string | null
          serial_number?: string | null
          status?: Database["public"]["Enums"]["machine_status"]
          updated_at?: string
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "machines_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "machines_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      route_template_exceptions: {
        Row: {
          created_at: string
          created_by: string | null
          exception_date: string
          id: string
          is_skipped: boolean
          notes: string | null
          override_driver_id: string | null
          route_template_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          exception_date: string
          id?: string
          is_skipped?: boolean
          notes?: string | null
          override_driver_id?: string | null
          route_template_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          exception_date?: string
          id?: string
          is_skipped?: boolean
          notes?: string | null
          override_driver_id?: string | null
          route_template_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_template_exceptions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_template_exceptions_override_driver_id_fkey"
            columns: ["override_driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_template_exceptions_route_template_id_fkey"
            columns: ["route_template_id"]
            isOneToOne: false
            referencedRelation: "route_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      route_template_stop_exception_machines: {
        Row: {
          created_at: string
          drink_count_required: boolean
          id: string
          machine_id: string
          route_template_stop_exception_id: string
          sequence_number: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          drink_count_required?: boolean
          id?: string
          machine_id: string
          route_template_stop_exception_id: string
          sequence_number: number
        }
        Update: {
          created_at?: string
          drink_count_required?: boolean
          id?: string
          machine_id?: string
          route_template_stop_exception_id?: string
          sequence_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "route_template_stop_exception_machines_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_template_stop_exception_route_template_stop_exceptio_fkey"
            columns: ["route_template_stop_exception_id"]
            isOneToOne: false
            referencedRelation: "route_template_stop_exceptions"
            referencedColumns: ["id"]
          },
        ]
      }
      route_template_stop_exceptions: {
        Row: {
          client_id: string | null
          created_at: string
          created_by: string | null
          drink_count_required: boolean
          exception_date: string
          exception_type: Database["public"]["Enums"]["route_stop_exception_type"]
          id: string
          machine_id: string | null
          notes: string | null
          route_template_id: string
          route_template_stop_id: string | null
          scheduled_end_time: string | null
          scheduled_start_time: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          drink_count_required?: boolean
          exception_date: string
          exception_type: Database["public"]["Enums"]["route_stop_exception_type"]
          id?: string
          machine_id?: string | null
          notes?: string | null
          route_template_id: string
          route_template_stop_id?: string | null
          scheduled_end_time?: string | null
          scheduled_start_time?: string | null
          updated_at?: string
        }
        Update: {
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          drink_count_required?: boolean
          exception_date?: string
          exception_type?: Database["public"]["Enums"]["route_stop_exception_type"]
          id?: string
          machine_id?: string | null
          notes?: string | null
          route_template_id?: string
          route_template_stop_id?: string | null
          scheduled_end_time?: string | null
          scheduled_start_time?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_template_stop_exceptions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_template_stop_exceptions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_template_stop_exceptions_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_template_stop_exceptions_route_template_id_fkey"
            columns: ["route_template_id"]
            isOneToOne: false
            referencedRelation: "route_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_template_stop_exceptions_route_template_stop_id_fkey"
            columns: ["route_template_stop_id"]
            isOneToOne: false
            referencedRelation: "route_template_stops"
            referencedColumns: ["id"]
          },
        ]
      }
      route_template_stop_machines: {
        Row: {
          created_at: string
          drink_count_required: boolean
          id: string
          machine_id: string
          route_template_stop_id: string
          sequence_number: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          drink_count_required?: boolean
          id?: string
          machine_id: string
          route_template_stop_id: string
          sequence_number: number
        }
        Update: {
          created_at?: string
          drink_count_required?: boolean
          id?: string
          machine_id?: string
          route_template_stop_id?: string
          sequence_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "route_template_stop_machines_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_template_stop_machines_route_template_stop_id_fkey"
            columns: ["route_template_stop_id"]
            isOneToOne: false
            referencedRelation: "route_template_stops"
            referencedColumns: ["id"]
          },
        ]
      }
      route_template_stops: {
        Row: {
          client_id: string
          created_at: string
          drink_count_required: boolean
          id: string
          machine_id: string | null
          notes: string | null
          route_template_id: string
          scheduled_end_time: string | null
          scheduled_start_time: string | null
          sequence_number: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          drink_count_required?: boolean
          id?: string
          machine_id?: string | null
          notes?: string | null
          route_template_id: string
          scheduled_end_time?: string | null
          scheduled_start_time?: string | null
          sequence_number: number
          updated_at?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          drink_count_required?: boolean
          id?: string
          machine_id?: string | null
          notes?: string | null
          route_template_id?: string
          scheduled_end_time?: string | null
          scheduled_start_time?: string | null
          sequence_number?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "route_template_stops_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_template_stops_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_template_stops_route_template_id_fkey"
            columns: ["route_template_id"]
            isOneToOne: false
            referencedRelation: "route_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      route_templates: {
        Row: {
          created_at: string
          created_by: string | null
          driver_id: string
          friday: boolean
          id: string
          is_active: boolean
          monday: boolean
          name: string
          notes: string | null
          saturday: boolean
          sunday: boolean
          thursday: boolean
          tuesday: boolean
          updated_at: string
          warehouse_id: string
          wednesday: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          driver_id: string
          friday?: boolean
          id?: string
          is_active?: boolean
          monday?: boolean
          name: string
          notes?: string | null
          saturday?: boolean
          sunday?: boolean
          thursday?: boolean
          tuesday?: boolean
          updated_at?: string
          warehouse_id: string
          wednesday?: boolean
        }
        Update: {
          created_at?: string
          created_by?: string | null
          driver_id?: string
          friday?: boolean
          id?: string
          is_active?: boolean
          monday?: boolean
          name?: string
          notes?: string | null
          saturday?: boolean
          sunday?: boolean
          thursday?: boolean
          tuesday?: boolean
          updated_at?: string
          warehouse_id?: string
          wednesday?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "route_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_templates_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "route_templates_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      routes: {
        Row: {
          created_at: string
          created_by: string | null
          driver_id: string | null
          id: string
          notes: string | null
          route_date: string
          source_route_template_id: string | null
          status: Database["public"]["Enums"]["route_status"]
          updated_at: string
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          driver_id?: string | null
          id?: string
          notes?: string | null
          route_date: string
          source_route_template_id?: string | null
          status?: Database["public"]["Enums"]["route_status"]
          updated_at?: string
          warehouse_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          driver_id?: string | null
          id?: string
          notes?: string | null
          route_date?: string
          source_route_template_id?: string | null
          status?: Database["public"]["Enums"]["route_status"]
          updated_at?: string
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "routes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routes_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routes_source_route_template_id_fkey"
            columns: ["source_route_template_id"]
            isOneToOne: false
            referencedRelation: "route_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routes_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      service_visit_photos: {
        Row: {
          captured_at: string
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["service_photo_kind"]
          machine_id: string
          source_visit_id: string
          stage: Database["public"]["Enums"]["service_photo_stage"]
          stop_id: string
          storage_path: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          captured_at: string
          created_at?: string
          id?: string
          kind: Database["public"]["Enums"]["service_photo_kind"]
          machine_id: string
          source_visit_id: string
          stage: Database["public"]["Enums"]["service_photo_stage"]
          stop_id: string
          storage_path: string
          uploaded_by: string
        }
        Update: {
          captured_at?: string
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["service_photo_kind"]
          machine_id?: string
          source_visit_id?: string
          stage?: Database["public"]["Enums"]["service_photo_stage"]
          stop_id?: string
          storage_path?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_visit_photos_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_visit_photos_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "stops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_visit_photos_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      service_visit_signatures: {
        Row: {
          client_id: string
          created_at: string
          id: string
          machine_id: string | null
          signed_at: string
          signed_by: string
          source_visit_id: string
          stop_id: string
          storage_path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          machine_id?: string | null
          signed_at: string
          signed_by: string
          source_visit_id: string
          stop_id: string
          storage_path: string
          updated_at?: string
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          machine_id?: string | null
          signed_at?: string
          signed_by?: string
          source_visit_id?: string
          stop_id?: string
          storage_path?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_visit_signatures_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_visit_signatures_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_visit_signatures_signed_by_fkey"
            columns: ["signed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_visit_signatures_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "stops"
            referencedColumns: ["id"]
          },
        ]
      }
      service_visit_summaries: {
        Row: {
          client_id: string
          closing_scanned_value: string | null
          closing_verified_at: string | null
          completed_at: string
          completed_by: string
          created_at: string
          email_sent_at: string | null
          id: string
          machine_id: string | null
          notification_attempts: number
          notification_claim_token: string | null
          notification_claimed_at: string | null
          notification_error: string | null
          notification_status: string
          source_visit_id: string
          stop_id: string
          summary: NonNullable<Json>
          survey_token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          closing_scanned_value?: string | null
          closing_verified_at?: string | null
          completed_at: string
          completed_by: string
          created_at?: string
          email_sent_at?: string | null
          id?: string
          machine_id?: string | null
          notification_attempts?: number
          notification_claim_token?: string | null
          notification_claimed_at?: string | null
          notification_error?: string | null
          notification_status?: string
          source_visit_id: string
          stop_id: string
          summary?: NonNullable<Json>
          survey_token?: string
          updated_at?: string
        }
        Update: {
          client_id?: string
          closing_scanned_value?: string | null
          closing_verified_at?: string | null
          completed_at?: string
          completed_by?: string
          created_at?: string
          email_sent_at?: string | null
          id?: string
          machine_id?: string | null
          notification_attempts?: number
          notification_claim_token?: string | null
          notification_claimed_at?: string | null
          notification_error?: string | null
          notification_status?: string
          source_visit_id?: string
          stop_id?: string
          summary?: NonNullable<Json>
          survey_token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_visit_summaries_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_visit_summaries_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_visit_summaries_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_visit_summaries_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "stops"
            referencedColumns: ["id"]
          },
        ]
      }
      service_visit_surveys: {
        Row: {
          id: string
          rating: number
          submitted_at: string
          summary_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          rating: number
          submitted_at?: string
          summary_id: string
        }
        Update: {
          id?: string
          rating?: number
          submitted_at?: string
          summary_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_visit_surveys_summary_id_fkey"
            columns: ["summary_id"]
            isOneToOne: true
            referencedRelation: "service_visit_summaries"
            referencedColumns: ["id"]
          },
        ]
      }
      stop_machines: {
        Row: {
          created_at: string
          drink_count_required: boolean
          id: string
          machine_id: string
          sequence_number: number
          stop_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          drink_count_required?: boolean
          id?: string
          machine_id: string
          sequence_number: number
          stop_id: string
        }
        Update: {
          created_at?: string
          drink_count_required?: boolean
          id?: string
          machine_id?: string
          sequence_number?: number
          stop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stop_machines_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stop_machines_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "stops"
            referencedColumns: ["id"]
          },
        ]
      }
      stops: {
        Row: {
          arrived_at: string | null
          client_id: string
          completed_at: string | null
          created_at: string
          drink_count_required: boolean
          id: string
          machine_id: string | null
          notes: string | null
          route_id: string
          scheduled_end_at: string | null
          scheduled_start_at: string | null
          sequence_number: number
          skipped_reason: string | null
          source_route_template_stop_id: string | null
          status: Database["public"]["Enums"]["stop_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          arrived_at?: string | null
          client_id: string
          completed_at?: string | null
          created_at?: string
          drink_count_required?: boolean
          id?: string
          machine_id?: string | null
          notes?: string | null
          route_id: string
          scheduled_end_at?: string | null
          scheduled_start_at?: string | null
          sequence_number: number
          skipped_reason?: string | null
          source_route_template_stop_id?: string | null
          status?: Database["public"]["Enums"]["stop_status"]
          updated_at?: string
        }
        Update: {
          arrived_at?: string | null
          client_id?: string
          completed_at?: string | null
          created_at?: string
          drink_count_required?: boolean
          id?: string
          machine_id?: string | null
          notes?: string | null
          route_id?: string
          scheduled_end_at?: string | null
          scheduled_start_at?: string | null
          sequence_number?: number
          skipped_reason?: string | null
          source_route_template_stop_id?: string | null
          status?: Database["public"]["Enums"]["stop_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stops_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stops_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stops_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stops_source_route_template_stop_id_fkey"
            columns: ["source_route_template_stop_id"]
            isOneToOne: false
            referencedRelation: "route_template_stops"
            referencedColumns: ["id"]
          },
        ]
      }
      technical_tickets: {
        Row: {
          assigned_to: string | null
          client_id: string
          created_at: string
          description: string
          id: string
          machine_id: string
          photo_storage_path: string | null
          reported_by: string
          resolved_at: string | null
          source_visit_id: string
          status: Database["public"]["Enums"]["technical_ticket_status"]
          stop_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          client_id: string
          created_at?: string
          description: string
          id?: string
          machine_id: string
          photo_storage_path?: string | null
          reported_by: string
          resolved_at?: string | null
          source_visit_id: string
          status?: Database["public"]["Enums"]["technical_ticket_status"]
          stop_id: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          client_id?: string
          created_at?: string
          description?: string
          id?: string
          machine_id?: string
          photo_storage_path?: string | null
          reported_by?: string
          resolved_at?: string | null
          source_visit_id?: string
          status?: Database["public"]["Enums"]["technical_ticket_status"]
          stop_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "technical_tickets_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "technical_tickets_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "technical_tickets_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "technical_tickets_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "technical_tickets_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "stops"
            referencedColumns: ["id"]
          },
        ]
      }
      time_entries: {
        Row: {
          auto_close_reason: string | null
          auto_closed_at: string | null
          clock_in_at: string
          clock_in_latitude: number | null
          clock_in_longitude: number | null
          clock_in_selfie_url: string | null
          clock_out_at: string | null
          clock_out_latitude: number | null
          clock_out_longitude: number | null
          created_at: string
          driver_id: string
          id: string
          is_geofence_override: boolean
          override_by: string | null
          override_reason: string | null
          review_note: string | null
          review_reason: string | null
          review_status: Database["public"]["Enums"]["time_entry_review_status"]
          reviewed_at: string | null
          reviewed_by: string | null
          route_id: string | null
          selfie_status: Database["public"]["Enums"]["selfie_verification_status"]
          shift_end_at: string | null
          status: Database["public"]["Enums"]["time_entry_status"]
          stop_id: string | null
          updated_at: string
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          auto_close_reason?: string | null
          auto_closed_at?: string | null
          clock_in_at?: string
          clock_in_latitude?: number | null
          clock_in_longitude?: number | null
          clock_in_selfie_url?: string | null
          clock_out_at?: string | null
          clock_out_latitude?: number | null
          clock_out_longitude?: number | null
          created_at?: string
          driver_id: string
          id?: string
          is_geofence_override?: boolean
          override_by?: string | null
          override_reason?: string | null
          review_note?: string | null
          review_reason?: string | null
          review_status?: Database["public"]["Enums"]["time_entry_review_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          route_id?: string | null
          selfie_status?: Database["public"]["Enums"]["selfie_verification_status"]
          shift_end_at?: string | null
          status?: Database["public"]["Enums"]["time_entry_status"]
          stop_id?: string | null
          updated_at?: string
          warehouse_id?: string | null
        }
        Update: {
          auto_close_reason?: string | null
          auto_closed_at?: string | null
          clock_in_at?: string
          clock_in_latitude?: number | null
          clock_in_longitude?: number | null
          clock_in_selfie_url?: string | null
          clock_out_at?: string | null
          clock_out_latitude?: number | null
          clock_out_longitude?: number | null
          created_at?: string
          driver_id?: string
          id?: string
          is_geofence_override?: boolean
          override_by?: string | null
          override_reason?: string | null
          review_note?: string | null
          review_reason?: string | null
          review_status?: Database["public"]["Enums"]["time_entry_review_status"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          route_id?: string | null
          selfie_status?: Database["public"]["Enums"]["selfie_verification_status"]
          shift_end_at?: string | null
          status?: Database["public"]["Enums"]["time_entry_status"]
          stop_id?: string | null
          updated_at?: string
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "time_entries_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_override_by_fkey"
            columns: ["override_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_stop_id_fkey"
            columns: ["stop_id"]
            isOneToOne: false
            referencedRelation: "stops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          address: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          is_active: boolean
          phone: string | null
          region: string | null
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          email?: string | null
          full_name: string
          id: string
          is_active?: boolean
          phone?: string | null
          region?: string | null
          role: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          phone?: string | null
          region?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Relationships: []
      }
      warehouse_audit_history: {
        Row: {
          created_at: string
          event_type: string
          id: string
          new_values: Json | null
          performed_by: string | null
          previous_values: Json | null
          product_assignment_id: string | null
          product_id: string | null
          reason: string | null
          region: string | null
          warehouse_code: string
          warehouse_id: string
          warehouse_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          new_values?: Json | null
          performed_by?: string | null
          previous_values?: Json | null
          product_assignment_id?: string | null
          product_id?: string | null
          reason?: string | null
          region?: string | null
          warehouse_code: string
          warehouse_id: string
          warehouse_name: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          new_values?: Json | null
          performed_by?: string | null
          previous_values?: Json | null
          product_assignment_id?: string | null
          product_id?: string | null
          reason?: string | null
          region?: string | null
          warehouse_code?: string
          warehouse_id?: string
          warehouse_name?: string
        }
        Relationships: []
      }
      warehouse_inventory_products: {
        Row: {
          created_at: string
          display_order: number
          id: string
          is_active: boolean
          minimum_stock_level: number
          par_level: number
          product_id: string
          updated_at: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          minimum_stock_level?: number
          par_level?: number
          product_id: string
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          minimum_stock_level?: number
          par_level?: number
          product_id?: string
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_inventory_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "inventory_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_inventory_products_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_reconciliation_transaction_cancellations: {
        Row: {
          cancelled_at: string
          cancelled_by: string
          idempotency_key: string
          transaction_type: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          cancelled_at?: string
          cancelled_by: string
          idempotency_key: string
          transaction_type: string
          warehouse_id: string
        }
        Update: {
          cancelled_at?: string
          cancelled_by?: string
          idempotency_key?: string
          transaction_type?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_reconciliation_transaction_cancella_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_reconciliation_transaction_cancella_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_stock_adjustments: {
        Row: {
          adjustment_quantity: number
          adjustment_type: string
          base_unit_snapshot: string
          created_at: string
          expected_packaging: NonNullable<Json>
          id: string
          idempotency_key: string
          movement_id: string
          previous_balance: number
          product_id: string
          reason: string
          recorded_at: string
          recorded_by: string
          resulting_balance: number | null
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          adjustment_quantity: number
          adjustment_type: string
          base_unit_snapshot: string
          created_at?: string
          expected_packaging: NonNullable<Json>
          id?: string
          idempotency_key: string
          movement_id: string
          previous_balance: number
          product_id: string
          reason: string
          recorded_at?: string
          recorded_by: string
          resulting_balance?: never
          warehouse_id: string
        }
        Update: {
          adjustment_quantity?: number
          adjustment_type?: string
          base_unit_snapshot?: string
          created_at?: string
          expected_packaging?: NonNullable<Json>
          id?: string
          idempotency_key?: string
          movement_id?: string
          previous_balance?: number
          product_id?: string
          reason?: string
          recorded_at?: string
          recorded_by?: string
          resulting_balance?: never
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_stock_adjustments_movement_id_fkey"
            columns: ["movement_id"]
            isOneToOne: true
            referencedRelation: "inventory_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_stock_adjustments_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "inventory_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_stock_adjustments_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_stock_adjustments_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_stock_initialization_items: {
        Row: {
          adjustment_quantity: number | null
          base_unit_snapshot: string
          counted_quantity: number
          created_at: string
          id: string
          initialization_id: string
          movement_id: string | null
          previous_balance: number
          product_id: string
        }
        ComputedFields: never
        Insert: {
          adjustment_quantity?: never
          base_unit_snapshot: string
          counted_quantity: number
          created_at?: string
          id?: string
          initialization_id: string
          movement_id?: string | null
          previous_balance: number
          product_id: string
        }
        Update: {
          adjustment_quantity?: never
          base_unit_snapshot?: string
          counted_quantity?: number
          created_at?: string
          id?: string
          initialization_id?: string
          movement_id?: string | null
          previous_balance?: number
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_stock_initialization_items_initialization_id_fkey"
            columns: ["initialization_id"]
            isOneToOne: false
            referencedRelation: "warehouse_stock_initializations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_stock_initialization_items_movement_id_fkey"
            columns: ["movement_id"]
            isOneToOne: true
            referencedRelation: "inventory_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_stock_initialization_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "inventory_products"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_stock_initializations: {
        Row: {
          confirmed_at: string
          confirmed_by: string
          created_at: string
          id: string
          idempotency_key: string
          notes: string | null
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string
          confirmed_by: string
          created_at?: string
          id?: string
          idempotency_key: string
          notes?: string | null
          warehouse_id: string
        }
        Update: {
          confirmed_at?: string
          confirmed_by?: string
          created_at?: string
          id?: string
          idempotency_key?: string
          notes?: string | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_stock_initializations_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_stock_initializations_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: true
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_stock_reconciliation_items: {
        Row: {
          adjustment_quantity: number | null
          base_unit_snapshot: string
          counted_quantity: number
          created_at: string
          expected_quantity: number
          id: string
          movement_id: string | null
          product_id: string
          reason: string | null
          reconciliation_id: string
        }
        ComputedFields: never
        Insert: {
          adjustment_quantity?: never
          base_unit_snapshot: string
          counted_quantity: number
          created_at?: string
          expected_quantity: number
          id?: string
          movement_id?: string | null
          product_id: string
          reason?: string | null
          reconciliation_id: string
        }
        Update: {
          adjustment_quantity?: never
          base_unit_snapshot?: string
          counted_quantity?: number
          created_at?: string
          expected_quantity?: number
          id?: string
          movement_id?: string | null
          product_id?: string
          reason?: string | null
          reconciliation_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_stock_reconciliation_items_movement_id_fkey"
            columns: ["movement_id"]
            isOneToOne: true
            referencedRelation: "inventory_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_stock_reconciliation_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "inventory_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_stock_reconciliation_items_reconciliation_id_fkey"
            columns: ["reconciliation_id"]
            isOneToOne: false
            referencedRelation: "warehouse_stock_reconciliations"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_stock_reconciliations: {
        Row: {
          confirmed_at: string
          confirmed_by: string
          created_at: string
          id: string
          idempotency_key: string
          notes: string | null
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string
          confirmed_by: string
          created_at?: string
          id?: string
          idempotency_key: string
          notes?: string | null
          warehouse_id: string
        }
        Update: {
          confirmed_at?: string
          confirmed_by?: string
          created_at?: string
          id?: string
          idempotency_key?: string
          notes?: string | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_stock_reconciliations_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_stock_reconciliations_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_supplier_receipt_cancellations: {
        Row: {
          cancelled_at: string
          cancelled_by: string
          idempotency_key: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          cancelled_at?: string
          cancelled_by: string
          idempotency_key: string
          warehouse_id: string
        }
        Update: {
          cancelled_at?: string
          cancelled_by?: string
          idempotency_key?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_supplier_receipt_cancellations_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_supplier_receipt_cancellations_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_supplier_receipt_items: {
        Row: {
          base_unit_snapshot: string
          created_at: string
          entered_issue_quantity: number
          entered_loose_quantity: number
          id: string
          issue_unit_snapshot: string
          movement_id: string
          normalized_quantity: number | null
          package_description_snapshot: string | null
          product_id: string
          receipt_id: string
          units_per_issue_unit_snapshot: number
        }
        ComputedFields: never
        Insert: {
          base_unit_snapshot: string
          created_at?: string
          entered_issue_quantity?: number
          entered_loose_quantity?: number
          id?: string
          issue_unit_snapshot: string
          movement_id: string
          normalized_quantity?: never
          package_description_snapshot?: string | null
          product_id: string
          receipt_id: string
          units_per_issue_unit_snapshot: number
        }
        Update: {
          base_unit_snapshot?: string
          created_at?: string
          entered_issue_quantity?: number
          entered_loose_quantity?: number
          id?: string
          issue_unit_snapshot?: string
          movement_id?: string
          normalized_quantity?: never
          package_description_snapshot?: string | null
          product_id?: string
          receipt_id?: string
          units_per_issue_unit_snapshot?: number
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_supplier_receipt_items_movement_id_fkey"
            columns: ["movement_id"]
            isOneToOne: true
            referencedRelation: "inventory_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_supplier_receipt_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "inventory_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_supplier_receipt_items_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: false
            referencedRelation: "warehouse_supplier_receipts"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_supplier_receipts: {
        Row: {
          created_at: string
          delivery_reference: string | null
          id: string
          idempotency_key: string
          notes: string | null
          received_at: string
          recorded_by: string
          supplier_name: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivery_reference?: string | null
          id?: string
          idempotency_key: string
          notes?: string | null
          received_at: string
          recorded_by: string
          supplier_name: string
          warehouse_id: string
        }
        Update: {
          created_at?: string
          delivery_reference?: string | null
          id?: string
          idempotency_key?: string
          notes?: string | null
          received_at?: string
          recorded_by?: string
          supplier_name?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_supplier_receipts_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_supplier_receipts_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouses: {
        Row: {
          address: string | null
          city: string | null
          code: string
          contact_person: string | null
          contact_phone: string | null
          created_at: string
          geofence_radius_meters: number
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          notes: string | null
          region: string | null
          status: Database["public"]["Enums"]["warehouse_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city?: string | null
          code: string
          contact_person?: string | null
          contact_phone?: string | null
          created_at?: string
          geofence_radius_meters?: number
          id?: string
          latitude?: number | null
          longitude?: number | null
          name: string
          notes?: string | null
          region?: string | null
          status?: Database["public"]["Enums"]["warehouse_status"]
          updated_at?: string
        }
        Update: {
          address?: string | null
          city?: string | null
          code?: string
          contact_person?: string | null
          contact_phone?: string | null
          created_at?: string
          geofence_radius_meters?: number
          id?: string
          latitude?: number | null
          longitude?: number | null
          name?: string
          notes?: string | null
          region?: string | null
          status?: Database["public"]["Enums"]["warehouse_status"]
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      active_fleet_locations: {
        Row: {
          accuracy_meters: number | null
          created_at: string | null
          driver_email: string | null
          driver_full_name: string | null
          driver_id: string | null
          driver_region: string | null
          heading: number | null
          id: string | null
          latitude: number | null
          longitude: number | null
          recorded_at: string | null
          route_date: string | null
          route_id: string | null
          route_status: Database["public"]["Enums"]["route_status"] | null
          speed_meters_per_second: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "location_pings_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_pings_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "routes"
            referencedColumns: ["id"]
          },
        ]
      }
      machine_service_history: {
        Row: {
          client_id: string | null
          client_name: string | null
          completed_at: string | null
          completed_by: string | null
          completed_by_name: string | null
          machine_id: string | null
          outcome: string | null
          reason: string | null
          source_visit_id: string | null
          stop_id: string | null
          summary_id: string | null
          visit_type: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      add_route_stop_exception: {
        Args: {
          p_client_id: string
          p_created_by?: string
          p_drink_count_required?: boolean
          p_exception_date: string
          p_machine_id?: string
          p_notes?: string
          p_route_template_id: string
          p_scheduled_end_time?: string
          p_scheduled_start_time?: string
        }
        Returns: string
      }
      add_route_template_stop_checked: {
        Args: {
          p_client_id: string
          p_drink_count_required: boolean
          p_machine_id?: string
          p_notes?: string
          p_route_template_id: string
          p_scheduled_end_time?: string
          p_scheduled_start_time?: string
        }
        Returns: undefined
      }
      apply_route_template_exception: {
        Args: {
          p_created_by?: string
          p_exception_date: string
          p_is_skipped: boolean
          p_notes?: string
          p_override_driver_id?: string
          p_route_template_id: string
        }
        Returns: string
      }
      assert_inventory_quantity_precision: {
        Args: { p_field_name: string; p_quantity: number }
        Returns: undefined
      }
      assert_route_occurrence_has_no_conflicts: {
        Args: { p_route_date: string; p_route_template_id: string }
        Returns: undefined
      }
      assert_route_template_has_no_conflicts: {
        Args: { p_route_template_id: string }
        Returns: undefined
      }
      attach_technical_ticket_photo: {
        Args: { p_storage_path: string; p_ticket_id: string }
        Returns: string
      }
      calculate_client_reserve_decrease: {
        Args: {
          p_current_reserve_before: number
          p_previous_reserve_after: number
        }
        Returns: number
      }
      cancel_operational_route: {
        Args: { p_route_id: string }
        Returns: undefined
      }
      claim_multi_machine_notification: {
        Args: { p_claim_token: string; p_summary_id: string }
        Returns: boolean
      }
      client_is_in_current_user_region: {
        Args: { target_client_id: string }
        Returns: boolean
      }
      complete_multi_machine_service_visit: {
        Args: {
          p_client_id: string
          p_completed_at: string
          p_route_id: string
          p_source_visit_id: string
          p_stop_id: string
          p_summary: Json
        }
        Returns: {
          email_sent_at: string
          notification_status: string
          summary_id: string
          survey_token: string
        }[]
      }
      confirm_driver_inventory_reconciliation: {
        Args: { p_reconciliation_id: string }
        Returns: undefined
      }
      create_driver_inventory_reconciliation: {
        Args: { p_driver_id: string; p_items: Json; p_notes?: string }
        Returns: string
      }
      create_inventory_product: {
        Args: {
          p_allows_loose_units?: boolean
          p_allows_partial_base_unit?: boolean
          p_base_unit: string
          p_business_types: Database["public"]["Enums"]["inventory_business_type"][]
          p_category: Database["public"]["Enums"]["inventory_product_category"]
          p_is_active?: boolean
          p_issue_unit: string
          p_name: string
          p_package_description?: string
          p_sku?: string
          p_sort_order?: number
          p_unit_label: string
          p_units_per_issue_unit: number
        }
        Returns: string
      }
      create_multi_machine_add_exception: {
        Args: {
          p_client_id: string
          p_created_by?: string
          p_exception_date: string
          p_machines: Json
          p_notes?: string
          p_route_template_id: string
          p_scheduled_end_time?: string
          p_scheduled_start_time?: string
        }
        Returns: string
      }
      create_multi_machine_route_stop: {
        Args: {
          p_client_id: string
          p_machines: Json
          p_notes?: string
          p_route_id: string
          p_scheduled_end_at?: string
          p_scheduled_start_at?: string
        }
        Returns: string
      }
      create_multi_machine_template_stop: {
        Args: {
          p_client_id: string
          p_machines: Json
          p_notes?: string
          p_route_template_id: string
          p_scheduled_end_time?: string
          p_scheduled_start_time?: string
        }
        Returns: string
      }
      current_user_has_client_stop: {
        Args: { target_client_id: string }
        Returns: boolean
      }
      current_user_has_machine_stop: {
        Args: { target_machine_id: string }
        Returns: boolean
      }
      current_user_has_route: {
        Args: { target_route_id: string }
        Returns: boolean
      }
      current_user_has_route_for_warehouse: {
        Args: { target_warehouse_id: string }
        Returns: boolean
      }
      current_user_region: { Args: Record<PropertyKey, never>; Returns: string }
      current_user_role: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["app_role"]
      }
      delete_route_template: {
        Args: { p_route_template_id: string }
        Returns: undefined
      }
      driver_inventory_get_stock_overview: {
        Args: { p_driver_id: string }
        Returns: Json
      }
      finalize_multi_machine_notification: {
        Args: {
          p_claim_token: string
          p_error?: string
          p_status: string
          p_summary_id: string
        }
        Returns: boolean
      }
      generate_routes_from_templates: {
        Args: { p_route_date: string; p_template_id?: string }
        Returns: {
          driver_id: string
          route_date: string
          route_id: string
          route_template_id: string
          stops_created: number
        }[]
      }
      get_driver_inventory_expected_balance: {
        Args: { p_as_of?: string; p_driver_id: string; p_product_id: string }
        Returns: {
          baseline_at: string
          baseline_quantity: number
          expected_quantity: number
          has_baseline: boolean
          inventory_location_id: string
          movement_delta: number
          normalized_unit: string
          product_id: string
        }[]
      }
      get_inventory_location_id: {
        Args: {
          p_entity_id: string
          p_location_type: Database["public"]["Enums"]["inventory_location_type"]
        }
        Returns: string
      }
      get_previous_client_reserve_balance: {
        Args: { p_before: string; p_client_id: string; p_product_id: string }
        Returns: number
      }
      is_ceo: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_driver: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_field_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_manager: { Args: Record<PropertyKey, never>; Returns: boolean }
      lock_multi_machine_inventory_stop: {
        Args: { p_source_visit_id: string; p_stop_id: string }
        Returns: undefined
      }
      machine_management_archive: {
        Args: { p_machine_id: string; p_reason: string }
        Returns: {
          client_id: string | null
          created_at: string
          id: string
          installed_at: string | null
          last_service_at: string | null
          model: string | null
          name: string | null
          qr_code: string | null
          region: string | null
          serial_number: string | null
          status: Database["public"]["Enums"]["machine_status"]
          updated_at: string
          warehouse_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "machines"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      machine_management_assert_no_recurring_dependencies: {
        Args: { p_machine_id: string }
        Returns: undefined
      }
      machine_management_assert_route_eligible: {
        Args: { p_client_id: string; p_machine_id: string }
        Returns: undefined
      }
      machine_management_assert_template_eligible: {
        Args: { p_template_id: string }
        Returns: undefined
      }
      machine_management_authorize: {
        Args: { p_region: string }
        Returns: string
      }
      machine_management_create: {
        Args: {
          p_client_id?: string
          p_installed_at?: string
          p_model?: string
          p_name: string
          p_qr_code?: string
          p_serial_number?: string
          p_warehouse_id?: string
        }
        Returns: {
          client_id: string | null
          created_at: string
          id: string
          installed_at: string | null
          last_service_at: string | null
          model: string | null
          name: string | null
          qr_code: string | null
          region: string | null
          serial_number: string | null
          status: Database["public"]["Enums"]["machine_status"]
          updated_at: string
          warehouse_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "machines"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      machine_management_delete: {
        Args: { p_machine_id: string }
        Returns: string
      }
      machine_management_get_serviced_machines: {
        Args: { p_summary_id: string }
        Returns: {
          completed_at: string
          machine_id: string
        }[]
      }
      machine_management_is_active_ceo: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      machine_management_is_active_field_staff: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      machine_management_is_regional_manager: {
        Args: { p_region: string }
        Returns: boolean
      }
      machine_management_lock_machine: {
        Args: { p_machine_id: string }
        Returns: {
          client_id: string | null
          created_at: string
          id: string
          installed_at: string | null
          last_service_at: string | null
          model: string | null
          name: string | null
          qr_code: string | null
          region: string | null
          serial_number: string | null
          status: Database["public"]["Enums"]["machine_status"]
          updated_at: string
          warehouse_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "machines"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      machine_management_record_lifecycle: {
        Args: {
          p_actor_id: string
          p_machine_id: string
          p_new_status: Database["public"]["Enums"]["machine_status"]
          p_previous_status: Database["public"]["Enums"]["machine_status"]
          p_reason: string
        }
        Returns: undefined
      }
      machine_management_resolve_region: {
        Args: { p_client_id: string; p_warehouse_id: string }
        Returns: string
      }
      machine_management_restore: {
        Args: {
          p_machine_id: string
          p_reason: string
          p_status: Database["public"]["Enums"]["machine_status"]
        }
        Returns: {
          client_id: string | null
          created_at: string
          id: string
          installed_at: string | null
          last_service_at: string | null
          model: string | null
          name: string | null
          qr_code: string | null
          region: string | null
          serial_number: string | null
          status: Database["public"]["Enums"]["machine_status"]
          updated_at: string
          warehouse_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "machines"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      machine_management_set_status: {
        Args: {
          p_machine_id: string
          p_reason: string
          p_status: Database["public"]["Enums"]["machine_status"]
        }
        Returns: {
          client_id: string | null
          created_at: string
          id: string
          installed_at: string | null
          last_service_at: string | null
          model: string | null
          name: string | null
          qr_code: string | null
          region: string | null
          serial_number: string | null
          status: Database["public"]["Enums"]["machine_status"]
          updated_at: string
          warehouse_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "machines"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      machine_management_sync_assignment: {
        Args: { p_actor_id: string; p_machine_id: string; p_notes?: string }
        Returns: undefined
      }
      machine_management_transfer: {
        Args: {
          p_client_id: string
          p_machine_id: string
          p_notes: string
          p_warehouse_id: string
        }
        Returns: {
          client_id: string | null
          created_at: string
          id: string
          installed_at: string | null
          last_service_at: string | null
          model: string | null
          name: string | null
          qr_code: string | null
          region: string | null
          serial_number: string | null
          status: Database["public"]["Enums"]["machine_status"]
          updated_at: string
          warehouse_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "machines"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      machine_management_update: {
        Args: {
          p_installed_at: string
          p_machine_id: string
          p_model: string
          p_name: string
          p_qr_code: string
          p_serial_number: string
        }
        Returns: {
          client_id: string | null
          created_at: string
          id: string
          installed_at: string | null
          last_service_at: string | null
          model: string | null
          name: string | null
          qr_code: string | null
          region: string | null
          serial_number: string | null
          status: Database["public"]["Enums"]["machine_status"]
          updated_at: string
          warehouse_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "machines"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      mark_service_stop_arrived: {
        Args: { p_arrived_at: string; p_stop_id: string }
        Returns: undefined
      }
      record_warehouse_driver_transfer: {
        Args: {
          p_driver_id: string
          p_issue_quantity: number
          p_loose_quantity: number
          p_movement_type: Database["public"]["Enums"]["inventory_movement_type"]
          p_occurred_at?: string
          p_product_id: string
          p_warehouse_id: string
        }
        Returns: string
      }
      record_warehouse_driver_transfer_batch: {
        Args: {
          p_driver_id: string
          p_items: Json
          p_movement_type: Database["public"]["Enums"]["inventory_movement_type"]
          p_occurred_at?: string
          p_warehouse_id: string
        }
        Returns: string[]
      }
      remove_route_stop_exception: {
        Args: {
          p_created_by?: string
          p_exception_date: string
          p_notes?: string
          p_route_template_id: string
          p_route_template_stop_id: string
        }
        Returns: string
      }
      remove_route_template_exception: {
        Args: { p_exception_id: string }
        Returns: undefined
      }
      save_client_delivery: {
        Args: {
          p_client_id: string
          p_confirmed_at: string
          p_items: Json
          p_machine_id: string
          p_source_visit_id: string
          p_stop_id: string
        }
        Returns: string
      }
      save_client_reserve_after_service: {
        Args: {
          p_calculated_at: string
          p_client_id: string
          p_machine_id: string
          p_source_visit_id: string
          p_stop_id: string
        }
        Returns: string
      }
      save_client_reserve_before_service: {
        Args: {
          p_client_id: string
          p_items: Json
          p_machine_id: string
          p_recorded_at: string
          p_source_visit_id: string
          p_stop_id: string
        }
        Returns: string
      }
      save_client_reserve_before_service_v2: {
        Args: {
          p_client_id: string
          p_items: Json
          p_machine_id: string
          p_recorded_at: string
          p_source_visit_id: string
          p_stop_id: string
        }
        Returns: string
      }
      save_inventory_audit: {
        Args: {
          p_client_id: string
          p_counted_at: string
          p_items: Json
          p_machine_id: string
          p_source_visit_id: string
          p_stop_id: string
        }
        Returns: string
      }
      save_inventory_restock_drop: {
        Args: {
          p_audit_id: string
          p_client_id: string
          p_confirmed_at: string
          p_items: Json
          p_machine_id: string
          p_source_visit_id: string
          p_stop_id: string
        }
        Returns: string
      }
      save_machine_service_confirmation: {
        Args: {
          p_client_id: string
          p_confirmed_at: string
          p_machine_id: string
          p_outcome: string
          p_reason?: string
          p_source_visit_id: string
          p_stop_id: string
        }
        Returns: string
      }
      set_route_template_active: {
        Args: { p_is_active: boolean; p_route_template_id: string }
        Returns: undefined
      }
      update_inventory_product: {
        Args: {
          p_allows_loose_units?: boolean
          p_allows_partial_base_unit?: boolean
          p_base_unit: string
          p_business_types: Database["public"]["Enums"]["inventory_business_type"][]
          p_category: Database["public"]["Enums"]["inventory_product_category"]
          p_is_active?: boolean
          p_issue_unit: string
          p_name: string
          p_package_description?: string
          p_product_id: string
          p_sku?: string
          p_sort_order?: number
          p_unit_label: string
          p_units_per_issue_unit: number
        }
        Returns: string
      }
      update_route_template_checked: {
        Args: {
          p_driver_id: string
          p_friday: boolean
          p_monday: boolean
          p_name: string
          p_notes?: string
          p_route_template_id: string
          p_saturday: boolean
          p_sunday: boolean
          p_thursday: boolean
          p_tuesday: boolean
          p_warehouse_id: string
          p_wednesday: boolean
        }
        Returns: undefined
      }
      upsert_service_visit_photo: {
        Args: {
          p_captured_at: string
          p_kind: Database["public"]["Enums"]["service_photo_kind"]
          p_machine_id: string
          p_source_visit_id: string
          p_stage: Database["public"]["Enums"]["service_photo_stage"]
          p_stop_id: string
          p_storage_path: string
        }
        Returns: {
          accepted: boolean
          photo_id: string
        }[]
      }
      warehouse_is_in_current_user_region: {
        Args: { target_warehouse_id: string }
        Returns: boolean
      }
      warehouse_management_archive: {
        Args: {
          p_confirm_physical_stock_empty: boolean
          p_reason: string
          p_warehouse_id: string
        }
        Returns: {
          address: string | null
          city: string | null
          code: string
          contact_person: string | null
          contact_phone: string | null
          created_at: string
          geofence_radius_meters: number
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          notes: string | null
          region: string | null
          status: Database["public"]["Enums"]["warehouse_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "warehouses"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_management_assert_can_archive: {
        Args: { p_warehouse_id: string }
        Returns: undefined
      }
      warehouse_management_assert_can_delete: {
        Args: { p_warehouse_id: string }
        Returns: undefined
      }
      warehouse_management_assert_operational: {
        Args: { p_require_geofence?: boolean; p_warehouse_id: string }
        Returns: undefined
      }
      warehouse_management_assert_product_has_no_stock: {
        Args: { p_product_id: string; p_warehouse_id: string }
        Returns: undefined
      }
      warehouse_management_assign_product: {
        Args: {
          p_display_order?: number
          p_minimum_stock_level?: number
          p_par_level?: number
          p_product_id: string
          p_warehouse_id: string
        }
        Returns: {
          created_at: string
          display_order: number
          id: string
          is_active: boolean
          minimum_stock_level: number
          par_level: number
          product_id: string
          updated_at: string
          warehouse_id: string
        }
        SetofOptions: {
          from: "*"
          to: "warehouse_inventory_products"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_management_assign_products_batch: {
        Args: {
          p_minimum_stock_level?: number
          p_par_level?: number
          p_product_ids: string[]
          p_warehouse_id: string
        }
        Returns: string[]
      }
      warehouse_management_authorize: {
        Args: { p_region: string }
        Returns: string
      }
      warehouse_management_create: {
        Args: {
          p_address?: string
          p_city?: string
          p_code: string
          p_contact_person?: string
          p_contact_phone?: string
          p_geofence_radius_meters?: number
          p_latitude?: number
          p_longitude?: number
          p_name: string
          p_notes?: string
          p_region: string
        }
        Returns: {
          address: string | null
          city: string | null
          code: string
          contact_person: string | null
          contact_phone: string | null
          created_at: string
          geofence_radius_meters: number
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          notes: string | null
          region: string | null
          status: Database["public"]["Enums"]["warehouse_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "warehouses"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_management_delete: {
        Args: {
          p_confirmation: string
          p_reason: string
          p_warehouse_id: string
        }
        Returns: string
      }
      warehouse_management_is_active_ceo: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      warehouse_management_is_regional_manager: {
        Args: { p_region: string }
        Returns: boolean
      }
      warehouse_management_lock_product_assignment: {
        Args: { p_assignment_id: string; p_warehouse_id: string }
        Returns: {
          created_at: string
          display_order: number
          id: string
          is_active: boolean
          minimum_stock_level: number
          par_level: number
          product_id: string
          updated_at: string
          warehouse_id: string
        }
        SetofOptions: {
          from: "*"
          to: "warehouse_inventory_products"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_management_lock_warehouse: {
        Args: { p_warehouse_id: string }
        Returns: {
          address: string | null
          city: string | null
          code: string
          contact_person: string | null
          contact_phone: string | null
          created_at: string
          geofence_radius_meters: number
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          notes: string | null
          region: string | null
          status: Database["public"]["Enums"]["warehouse_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "warehouses"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_management_record_audit: {
        Args: {
          p_event_type: string
          p_new_values?: Json
          p_previous_values?: Json
          p_product_assignment_id?: string
          p_product_id?: string
          p_reason?: string
          p_warehouse: Omit<
            Database["public"]["Tables"]["warehouses"]["Row"],
            Database["public"]["Tables"]["warehouses"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      warehouse_management_remove_product: {
        Args: {
          p_assignment_id: string
          p_confirm_physical_stock_empty: boolean
          p_reason: string
          p_warehouse_id: string
        }
        Returns: string
      }
      warehouse_management_restore: {
        Args: { p_reason: string; p_warehouse_id: string }
        Returns: {
          address: string | null
          city: string | null
          code: string
          contact_person: string | null
          contact_phone: string | null
          created_at: string
          geofence_radius_meters: number
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          notes: string | null
          region: string | null
          status: Database["public"]["Enums"]["warehouse_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "warehouses"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_management_set_product_active: {
        Args: {
          p_assignment_id: string
          p_confirm_physical_stock_empty?: boolean
          p_is_active: boolean
          p_reason: string
          p_warehouse_id: string
        }
        Returns: {
          created_at: string
          display_order: number
          id: string
          is_active: boolean
          minimum_stock_level: number
          par_level: number
          product_id: string
          updated_at: string
          warehouse_id: string
        }
        SetofOptions: {
          from: "*"
          to: "warehouse_inventory_products"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_management_update: {
        Args: {
          p_address: string
          p_city: string
          p_code: string
          p_contact_person: string
          p_contact_phone: string
          p_geofence_radius_meters: number
          p_latitude: number
          p_longitude: number
          p_name: string
          p_notes: string
          p_region: string
          p_warehouse_id: string
        }
        Returns: {
          address: string | null
          city: string | null
          code: string
          contact_person: string | null
          contact_phone: string | null
          created_at: string
          geofence_radius_meters: number
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          notes: string | null
          region: string | null
          status: Database["public"]["Enums"]["warehouse_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "warehouses"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_management_update_product: {
        Args: {
          p_assignment_id: string
          p_display_order: number
          p_minimum_stock_level: number
          p_par_level: number
          p_warehouse_id: string
        }
        Returns: {
          created_at: string
          display_order: number
          id: string
          is_active: boolean
          minimum_stock_level: number
          par_level: number
          product_id: string
          updated_at: string
          warehouse_id: string
        }
        SetofOptions: {
          from: "*"
          to: "warehouse_inventory_products"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      warehouse_management_validate_metadata: {
        Args: {
          p_code: string
          p_geofence_radius_meters: number
          p_latitude: number
          p_longitude: number
          p_name: string
          p_region: string
        }
        Returns: undefined
      }
      warehouse_management_validate_product_config: {
        Args: {
          p_display_order: number
          p_minimum_stock_level: number
          p_par_level: number
          p_product_id: string
          p_require_active?: boolean
        }
        Returns: undefined
      }
      warehouse_reconciliation_lock_key: {
        Args: { p_key: string; p_type: string }
        Returns: undefined
      }
      warehouse_stock_can_read: {
        Args: { p_warehouse_id: string }
        Returns: boolean
      }
      warehouse_stock_confirm_reconciliation: {
        Args: {
          p_idempotency_key: string
          p_items: Json
          p_notes?: string
          p_snapshot_token: string
          p_warehouse_id: string
        }
        Returns: string
      }
      warehouse_stock_get_balances: {
        Args: { p_warehouse_id: string }
        Returns: {
          ledger_balance: number
          product_id: string
        }[]
      }
      warehouse_stock_get_history: {
        Args: {
          p_event_type?: string
          p_page?: number
          p_page_size?: number
          p_warehouse_id: string
        }
        Returns: Json
      }
      warehouse_stock_get_initialization_preview: {
        Args: { p_warehouse_id: string }
        Returns: Json
      }
      warehouse_stock_get_location_id: {
        Args: { p_warehouse_id: string }
        Returns: string
      }
      warehouse_stock_get_movements: {
        Args: {
          p_date_from?: string
          p_date_to?: string
          p_movement_type?: Database["public"]["Enums"]["inventory_movement_type"]
          p_page?: number
          p_page_size?: number
          p_product_id?: string
          p_warehouse_id: string
        }
        Returns: Json
      }
      warehouse_stock_get_overview: {
        Args: { p_warehouse_id: string }
        Returns: Json
      }
      warehouse_stock_get_product_balance: {
        Args: { p_product_id: string; p_warehouse_id: string }
        Returns: number
      }
      warehouse_stock_get_reconciliation_details: {
        Args: { p_reconciliation_id: string; p_warehouse_id: string }
        Returns: Json
      }
      warehouse_stock_get_reconciliation_preview: {
        Args: { p_warehouse_id: string }
        Returns: Json
      }
      warehouse_stock_get_summaries: {
        Args: { p_warehouse_ids: string[] }
        Returns: {
          active_product_count: number
          in_stock_count: number
          is_initialized: boolean
          low_stock_count: number
          out_of_stock_count: number
          warehouse_id: string
        }[]
      }
      warehouse_stock_initialization_snapshot: {
        Args: { p_warehouse_id: string }
        Returns: Json
      }
      warehouse_stock_initialize: {
        Args: {
          p_idempotency_key: string
          p_items: Json
          p_notes?: string
          p_snapshot_token: string
          p_warehouse_id: string
        }
        Returns: string
      }
      warehouse_stock_is_initialized: {
        Args: { p_warehouse_id: string }
        Returns: boolean
      }
      warehouse_stock_lock_receipt_key: {
        Args: { p_key: string }
        Returns: undefined
      }
      warehouse_stock_lock_writer: {
        Args: { p_warehouse_id: string }
        Returns: undefined
      }
      warehouse_stock_reconciliation_snapshot: {
        Args: { p_warehouse_id: string }
        Returns: Json
      }
      warehouse_stock_record_adjustment: {
        Args: {
          p_adjustment_type: string
          p_expected_balance: number
          p_expected_packaging: Json
          p_idempotency_key: string
          p_product_id: string
          p_quantity: number
          p_reason: string
          p_warehouse_id: string
        }
        Returns: string
      }
      warehouse_stock_record_supplier_receipt: {
        Args: {
          p_delivery_reference?: string
          p_idempotency_key: string
          p_items: Json
          p_notes?: string
          p_received_at: string
          p_supplier_name: string
          p_warehouse_id: string
        }
        Returns: string
      }
      warehouse_stock_resolve_reconciliation_transaction: {
        Args: {
          p_idempotency_key: string
          p_transaction_type: string
          p_warehouse_id: string
        }
        Returns: Json
      }
      warehouse_stock_resolve_supplier_receipt: {
        Args: { p_idempotency_key: string; p_warehouse_id: string }
        Returns: Json
      }
    }
    Enums: {
      app_role: "driver" | "tech" | "manager" | "ceo"
      client_reserve_snapshot_stage: "before_service" | "after_service"
      inventory_business_type: "ocs" | "horeca"
      inventory_location_type:
        | "warehouse"
        | "driver"
        | "client_reserve"
        | "machine"
      inventory_movement_type:
        | "warehouse_issue"
        | "client_delivery"
        | "machine_refill"
        | "warehouse_return"
        | "adjustment"
        | "supplier_receipt"
        | "warehouse_opening_adjustment"
        | "warehouse_reconciliation_adjustment"
        | "warehouse_manual_adjustment"
        | "warehouse_write_off"
      inventory_product_category:
        | "coffee"
        | "powders"
        | "sweeteners_stirrers"
        | "cups_lids"
        | "creamers"
        | "cleaning"
      inventory_reconciliation_status: "draft" | "confirmed"
      machine_status:
        | "active"
        | "inactive"
        | "maintenance"
        | "retired"
        | "stored"
      route_status:
        | "draft"
        | "scheduled"
        | "in_progress"
        | "completed"
        | "cancelled"
      route_stop_exception_type: "add" | "remove"
      selfie_verification_status: "required" | "uploaded" | "missing" | "waived"
      service_photo_kind: "exterior" | "interior_hopper" | "completed_machine"
      service_photo_stage: "before" | "after" | "signature"
      stop_status: "pending" | "in_progress" | "completed" | "skipped"
      technical_ticket_status: "open" | "in_progress" | "resolved" | "cancelled"
      time_entry_review_status: "pending" | "approved" | "flagged" | "rejected"
      time_entry_status: "open" | "closed" | "flagged" | "manager_override"
      warehouse_status: "active" | "archived"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["driver", "tech", "manager", "ceo"],
      client_reserve_snapshot_stage: ["before_service", "after_service"],
      inventory_business_type: ["ocs", "horeca"],
      inventory_location_type: [
        "warehouse",
        "driver",
        "client_reserve",
        "machine",
      ],
      inventory_movement_type: [
        "warehouse_issue",
        "client_delivery",
        "machine_refill",
        "warehouse_return",
        "adjustment",
        "supplier_receipt",
        "warehouse_opening_adjustment",
        "warehouse_reconciliation_adjustment",
        "warehouse_manual_adjustment",
        "warehouse_write_off",
      ],
      inventory_product_category: [
        "coffee",
        "powders",
        "sweeteners_stirrers",
        "cups_lids",
        "creamers",
        "cleaning",
      ],
      inventory_reconciliation_status: ["draft", "confirmed"],
      machine_status: [
        "active",
        "inactive",
        "maintenance",
        "retired",
        "stored",
      ],
      route_status: [
        "draft",
        "scheduled",
        "in_progress",
        "completed",
        "cancelled",
      ],
      route_stop_exception_type: ["add", "remove"],
      selfie_verification_status: ["required", "uploaded", "missing", "waived"],
      service_photo_kind: ["exterior", "interior_hopper", "completed_machine"],
      service_photo_stage: ["before", "after", "signature"],
      stop_status: ["pending", "in_progress", "completed", "skipped"],
      technical_ticket_status: ["open", "in_progress", "resolved", "cancelled"],
      time_entry_review_status: ["pending", "approved", "flagged", "rejected"],
      time_entry_status: ["open", "closed", "flagged", "manager_override"],
      warehouse_status: ["active", "archived"],
    },
  },
} as const
