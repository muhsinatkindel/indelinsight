export const BRANCH_MAPPING_GROUPS = [
  {
    key: "business",
    title: "Business",
    fields: [
      {
        key: "businessHead",
        idKey: "businessHeadId",
        shortLabel: "BH",
        roleName: "Business Head",
        label: "BH - Business Head",
        emptyLabel: "---No BH---",
      },
      {
        key: "stateHead",
        idKey: "stateHeadId",
        shortLabel: "SH",
        roleName: "State Head",
        label: "SH - State Head",
        emptyLabel: "---No SH---",
      },
      {
        key: "seniorRegionalManager",
        idKey: "seniorRegionalManagerId",
        shortLabel: "SRM",
        roleName: "Senior Regional Manager",
        label: "SRM - Senior Regional Manager",
        emptyLabel: "---No SRM---",
      },
      {
        key: "regionalManager",
        idKey: "regionalManagerId",
        shortLabel: "RM",
        roleName: "Regional Manager",
        label: "RM - Regional Manager",
        emptyLabel: "---No RM---",
      },
      {
        key: "areaManager",
        idKey: "areaManagerId",
        shortLabel: "AM",
        roleName: "Area Manager",
        label: "AM - Area Manager",
        emptyLabel: "---No AM---",
      },
    ],
  },
  {
    key: "operation",
    title: "Operation",
    fields: [
      {
        key: "operationsHead",
        idKey: "operationsHeadId",
        shortLabel: "OPSH",
        roleName: "Operations Head",
        label: "OPSH - Operations Head",
        emptyLabel: "---No OPSH---",
      },
      {
        key: "generalManager",
        idKey: "generalManagerId",
        shortLabel: "GM",
        roleName: "General Manager",
        label: "GM - General Manager",
        emptyLabel: "---No GM---",
      },
      {
        key: "stateOperationManager",
        idKey: "stateOperationManagerId",
        shortLabel: "STOPS",
        roleName: "State Operation Manager",
        label: "STOPS - State Operation Manager",
        emptyLabel: "---No STOPS---",
      },
      {
        key: "zonalOperationManager",
        idKey: "zonalOperationManagerId",
        shortLabel: "ZOM",
        roleName: "Zonal Operation Manager",
        label: "ZOM - Zonal Operation Manager",
        emptyLabel: "---No ZOM---",
      },
      {
        key: "areaOperationManager",
        idKey: "areaOperationManagerId",
        shortLabel: "AOM",
        roleName: "Area Operation Manager",
        label: "AOM - Area Operation Manager",
        emptyLabel: "---No AOM---",
      },
    ],
  },
  {
    key: "admin",
    title: "Admin",
    fields: [
      {
        key: "regionalAdmin",
        idKey: "regionalAdminId",
        shortLabel: "RGAD",
        roleName: "Regional Admin",
        label: "RGAD - Regional Admin",
        emptyLabel: "---No RGAD---",
      },
    ],
  },
  {
    key: "infra",
    title: "Infra",
    fields: [
      {
        key: "infraAdmin",
        idKey: "infraAdminId",
        shortLabel: "INFAD",
        roleName: "Infra Admin",
        label: "INFAD - Infra Admin",
        emptyLabel: "---No INFAD---",
      },
    ],
  },
  {
    key: "itNetworkSupport",
    title: "IT Network Support",
    fields: [
      {
        key: "itNetworkSupport",
        idKey: "itNetworkSupportId",
        shortLabel: "ITSUP",
        roleName: "IT Network Support",
        label: "ITSUP - IT Network Support",
        emptyLabel: "---No ITSUP---",
      },
    ],
  },
];

export const BRANCH_MAPPING_FIELDS = BRANCH_MAPPING_GROUPS.flatMap(
  (group) => group.fields,
);

export const EMPTY_BRANCH_MAPPING_OPTIONS = Object.fromEntries(
  BRANCH_MAPPING_FIELDS.map((field) => [field.key, []]),
);

export const INITIAL_BRANCH_MAPPING_FORM = Object.fromEntries(
  BRANCH_MAPPING_FIELDS.map((field) => [field.key, ""]),
);
