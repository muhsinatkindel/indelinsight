import React from "react";
import { useNavigate } from "react-router-dom";

export default function RegistrationTypeSelector({ selected }) {
  const navigate = useNavigate();

  return (
    <fieldset className="registration-type-selector">
      <legend>Registration type</legend>
      <label>
        <input
          type="radio"
          name="registrationType"
          value="user"
          checked={selected === "user"}
          onChange={() => navigate("/register/user")}
        />
        User
      </label>
      <label>
        <input
          type="radio"
          name="registrationType"
          value="branch"
          checked={selected === "branch"}
          onChange={() => navigate("/register/branch")}
        />
        Branch
      </label>
    </fieldset>
  );
}
